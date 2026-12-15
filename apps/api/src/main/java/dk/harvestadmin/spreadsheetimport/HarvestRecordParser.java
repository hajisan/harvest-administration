package dk.harvestadmin.spreadsheetimport;

import dk.harvestadmin.common.IsoWeeks;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads the week sheets of the farm's harvest record (US-IM-01). A week sheet is named after the
 * week and the customer, e.g. "Uge 12 Nord" or "Uge 1 2031 Syd", where the ending is looked up in
 * the import settings. Other sheets, such as the year overview, are left out.
 *
 * <p>Columns are found from their headers, never from fixed letters, and the header row is found
 * from its contents, because some week sheets have an inserted column or row (AC4):
 *
 * <ul>
 *   <li>the header row is the first row with a "mandag" cell, and every weekday header in it is a day
 *       column,
 *   <li>"Pr. Kg." is the price per kg of the row for the week,
 *   <li>"Afgrøde" to the right of the days is the row's total, which crop rows have and category rows
 *       do not,
 *   <li>the crop names are in the leftmost column before the days that holds text.
 * </ul>
 *
 * <p>The rows end at the row whose total says "Omsætning".
 */
final class HarvestRecordParser {

    private static final Pattern WEEK_SHEET =
            Pattern.compile("^uge (\\d{1,2})(?: (\\d{4}))? (.+)$", Pattern.CASE_INSENSITIVE);

    private static final List<String> WEEKDAYS =
            List.of("mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag", "søndag");

    /** Monday to Friday must be there. Saturday and Sunday are read if the sheet has them. */
    private static final int REQUIRED_WEEKDAYS = 5;

    private static final String PRICE_HEADER = "prkg";
    private static final String TOTAL_HEADER = "afgrøde";
    private static final String END_OF_ROWS = "omsætning";
    private static final int MAX_PRICE_DECIMALS = 2;

    private final Map<String, String> customerBySheetEnding;
    private final int defaultYear;

    private final List<String> categories = new ArrayList<>();
    private final Map<String, String> cropCategories = new LinkedHashMap<>();
    private final List<RecordedWeighing> weighings = new ArrayList<>();
    private final List<WeekPrice> weekPrices = new ArrayList<>();
    private final List<String> weekSheets = new ArrayList<>();
    private final List<String> ignoredSheets = new ArrayList<>();
    private final List<String> warnings = new ArrayList<>();
    private final List<String> problems = new ArrayList<>();

    private HarvestRecordParser(Map<String, String> customerBySheetEnding, int defaultYear) {
        this.customerBySheetEnding = customerBySheetEnding;
        this.defaultYear = defaultYear;
    }

    /**
     * Reads every week sheet.
     *
     * @param customerBySheetEnding the customer name for each sheet name ending, e.g. "Nord"
     * @param defaultYear the ISO year of week sheets whose name has no year
     */
    static HarvestRecord parse(List<WorkbookSheet> sheets, Map<String, String> customerBySheetEnding, int defaultYear) {
        HarvestRecordParser parser = new HarvestRecordParser(customerBySheetEnding, defaultYear);
        sheets.forEach(parser::readSheet);
        return parser.record();
    }

    private HarvestRecord record() {
        return new HarvestRecord(
                List.copyOf(categories),
                new LinkedHashMap<>(cropCategories),
                List.copyOf(weighings),
                List.copyOf(weekPrices),
                List.copyOf(weekSheets),
                List.copyOf(ignoredSheets),
                List.copyOf(warnings),
                List.copyOf(problems));
    }

    private void readSheet(WorkbookSheet sheet) {
        Matcher name = WEEK_SHEET.matcher(sheet.name().strip());
        if (!name.matches()) {
            ignoredSheets.add(sheet.name());
            return;
        }
        String customer = customerBySheetEnding.get(name.group(3).strip());
        if (customer == null) {
            problems.add(sheet.name() + ": no customer for the ending \"" + name.group(3).strip()
                    + "\" in customerSheets");
            return;
        }
        int year = name.group(2) == null ? defaultYear : Integer.parseInt(name.group(2));
        int week = Integer.parseInt(name.group(1));
        if (week < IsoWeeks.FIRST_WEEK || week > IsoWeeks.weeksIn(year)) {
            problems.add(sheet.name() + ": " + year + " has no week " + week);
            return;
        }
        weekSheets.add(sheet.name());
        layoutOf(sheet).ifPresent(layout -> readRows(sheet, layout, customer, IsoWeeks.monday(year, week)));
    }

    /** The columns of a week sheet and the rows that hold categories and crops. */
    private record Layout(
            int nameColumn, Map<Integer, Integer> dayOffsetByColumn, int priceColumn, int totalColumn,
            List<WorkbookSheet.Row> rows) {}

    private Optional<Layout> layoutOf(WorkbookSheet sheet) {
        int headerIndex = -1;
        for (int i = 0; i < sheet.rows().size() && headerIndex < 0; i++) {
            if (columnWithHeader(sheet.rows().get(i), WEEKDAYS.getFirst(), -1).isPresent()) {
                headerIndex = i;
            }
        }
        if (headerIndex < 0) {
            problems.add(sheet.name() + ": no header row with \"mandag\"");
            return Optional.empty();
        }
        WorkbookSheet.Row header = sheet.rows().get(headerIndex);
        Map<Integer, Integer> dayOffsetByColumn = new LinkedHashMap<>();
        for (int day = 0; day < WEEKDAYS.size(); day++) {
            int offset = day;
            columnWithHeader(header, WEEKDAYS.get(day), -1).ifPresent(column -> dayOffsetByColumn.put(column, offset));
        }
        int lastDayColumn = dayOffsetByColumn.keySet().stream().max(Integer::compare).orElseThrow();
        Optional<Integer> priceColumn = columnWithHeader(header, PRICE_HEADER, -1);
        Optional<Integer> totalColumn = columnWithHeader(header, TOTAL_HEADER, lastDayColumn);
        if (dayOffsetByColumn.size() < REQUIRED_WEEKDAYS || priceColumn.isEmpty() || totalColumn.isEmpty()) {
            problems.add(sheet.name() + ": the header row " + header.number()
                    + " needs the columns mandag to fredag, \"Pr. Kg.\" and \"Afgrøde\" after the days");
            return Optional.empty();
        }
        List<WorkbookSheet.Row> rows = rowsBelow(sheet, headerIndex, totalColumn.get());
        int firstDayColumn = dayOffsetByColumn.keySet().stream().min(Integer::compare).orElseThrow();
        Optional<Integer> nameColumn = nameColumn(rows, firstDayColumn);
        if (nameColumn.isEmpty()) {
            problems.add(sheet.name() + ": no crop names to the left of \"mandag\"");
            return Optional.empty();
        }
        return Optional.of(new Layout(nameColumn.get(), dayOffsetByColumn, priceColumn.get(), totalColumn.get(), rows));
    }

    /** The rows between the header row and the "Omsætning" row. */
    private static List<WorkbookSheet.Row> rowsBelow(WorkbookSheet sheet, int headerIndex, int totalColumn) {
        List<WorkbookSheet.Row> rows = new ArrayList<>();
        for (WorkbookSheet.Row row : sheet.rows().subList(headerIndex + 1, sheet.rows().size())) {
            if (normalised(row.text(totalColumn)).startsWith(END_OF_ROWS)) {
                break;
            }
            rows.add(row);
        }
        return rows;
    }

    /** The leftmost column before the days with text in it. A column inserted before the names is empty. */
    private static Optional<Integer> nameColumn(List<WorkbookSheet.Row> rows, int firstDayColumn) {
        for (int column = 0; column < firstDayColumn; column++) {
            int candidate = column;
            if (rows.stream().anyMatch(row -> row.value(candidate) instanceof String)) {
                return Optional.of(column);
            }
        }
        return Optional.empty();
    }

    private void readRows(WorkbookSheet sheet, Layout layout, String customer, LocalDate monday) {
        String category = null;
        Set<String> cropsInSheet = new HashSet<>();
        for (WorkbookSheet.Row row : layout.rows()) {
            // A number where a name should be is a name formula pointing at an empty cell.
            String name = row.value(layout.nameColumn()) instanceof String text ? text : "";
            if (name.isEmpty()) {
                warnAboutValues(sheet, row, layout, "values without a crop name are not imported");
            } else if (row.isEmpty(layout.totalColumn())) {
                category = name;
                if (!categories.contains(name)) {
                    categories.add(name);
                }
                warnAboutValues(sheet, row, layout, "values on the category row \"" + name + "\" are not imported");
            } else if (category == null) {
                problems.add(cellOf(sheet, row, layout.nameColumn()) + ": the crop \"" + name
                        + "\" has no category above it");
            } else if (!cropsInSheet.add(name)) {
                problems.add(cellOf(sheet, row, layout.nameColumn()) + ": the crop \"" + name
                        + "\" is in the sheet twice");
            } else {
                cropCategories.putIfAbsent(name, category);
                readCropRow(sheet, row, layout, customer, monday, name);
            }
        }
    }

    private void readCropRow(
            WorkbookSheet sheet, WorkbookSheet.Row row, Layout layout, String customer, LocalDate monday, String crop) {
        BigDecimal price = priceIn(sheet, row, layout.priceColumn());
        long weekGrams = 0;
        for (Map.Entry<Integer, Integer> day : layout.dayOffsetByColumn().entrySet()) {
            Optional<Integer> grams = gramsIn(sheet, row, day.getKey());
            if (grams.isPresent()) {
                weekGrams += grams.get();
                LocalDate weighedOn = monday.plusDays(day.getValue());
                weighings.add(new RecordedWeighing(
                        cellOf(sheet, row, day.getKey()), customer, crop, weighedOn, grams.get(), price));
            }
        }
        if (price != null) {
            weekPrices.add(new WeekPrice(crop, customer, monday, price, weekGrams));
        }
    }

    /** The price per kg on the row, or {@code null} if it is empty or 0 ("missing price", AC3). */
    private BigDecimal priceIn(WorkbookSheet sheet, WorkbookSheet.Row row, int column) {
        Optional<BigDecimal> price = numberIn(sheet, row, column);
        if (price.isEmpty() || price.get().signum() == 0) {
            return null;
        }
        if (price.get().signum() < 0 || price.get().stripTrailingZeros().scale() > MAX_PRICE_DECIMALS) {
            problems.add(cellOf(sheet, row, column) + ": the price " + price.get().toPlainString()
                    + " must be above 0 with at most " + MAX_PRICE_DECIMALS + " decimals");
            return null;
        }
        return price.get();
    }

    /** Whole grams above 0, or nothing for an empty cell or 0. */
    private Optional<Integer> gramsIn(WorkbookSheet sheet, WorkbookSheet.Row row, int column) {
        Optional<BigDecimal> grams = numberIn(sheet, row, column);
        if (grams.isEmpty() || grams.get().signum() == 0) {
            return Optional.empty();
        }
        if (grams.get().signum() < 0 || grams.get().stripTrailingZeros().scale() > 0) {
            problems.add(cellOf(sheet, row, column) + ": the weight " + grams.get().toPlainString()
                    + " must be whole grams above 0");
            return Optional.empty();
        }
        try {
            return Optional.of(grams.get().intValueExact());
        } catch (ArithmeticException e) {
            problems.add(cellOf(sheet, row, column) + ": the weight " + grams.get().toPlainString() + " is too large");
            return Optional.empty();
        }
    }

    /** A number, also one typed as text with a decimal comma. Other text is a problem. */
    private Optional<BigDecimal> numberIn(WorkbookSheet sheet, WorkbookSheet.Row row, int column) {
        Object value = row.value(column);
        if (value == null) {
            return Optional.empty();
        }
        if (value instanceof BigDecimal number) {
            return Optional.of(number);
        }
        try {
            return Optional.of(new BigDecimal(((String) value).replace(',', '.')));
        } catch (NumberFormatException e) {
            problems.add(cellOf(sheet, row, column) + ": \"" + value + "\" is not a number");
            return Optional.empty();
        }
    }

    private void warnAboutValues(WorkbookSheet sheet, WorkbookSheet.Row row, Layout layout, String what) {
        List<String> cells = new ArrayList<>();
        for (int column : layout.dayOffsetByColumn().keySet()) {
            if (!row.isEmpty(column)) {
                cells.add(row.address(column) + "=" + row.text(column));
            }
        }
        if (!row.isEmpty(layout.priceColumn())) {
            cells.add(row.address(layout.priceColumn()) + "=" + row.text(layout.priceColumn()));
        }
        if (!cells.isEmpty()) {
            warnings.add(sheet.name() + " row " + row.number() + ": " + what + " (" + String.join(", ", cells) + ")");
        }
    }

    private static String cellOf(WorkbookSheet sheet, WorkbookSheet.Row row, int column) {
        return sheet.name() + "!" + row.address(column);
    }

    /** The column whose header matches, to the right of {@code after}. */
    private static Optional<Integer> columnWithHeader(WorkbookSheet.Row header, String wanted, int after) {
        return header.cells().keySet().stream()
                .filter(column -> column > after)
                .filter(column -> normalised(header.text(column)).equals(wanted))
                .min(Integer::compare);
    }

    /** "Pr. Kg." and "pr kg" are the same header. */
    private static String normalised(String text) {
        return text.toLowerCase(Locale.ROOT).replace(".", "").replace(" ", "");
    }
}
