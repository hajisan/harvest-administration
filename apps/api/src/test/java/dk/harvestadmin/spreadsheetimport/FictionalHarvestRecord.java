package dk.harvestadmin.spreadsheetimport;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.IntStream;

/**
 * A fictional harvest record laid out like the farm's week sheets, for tests (US-IM-01 AC6). Every
 * name and number here is made up.
 *
 * <p>A week sheet has a title row, a header row with the weekdays, "Afgrøde" (the row's total),
 * "Pr. Kg." and "Ialt", category rows with only a name, crop rows with grams per day and a price,
 * and a last row with "Omsætning". The crop names in later sheets are formulas pointing at the
 * first sheet, as in the farm's sheet.
 *
 * <p>The standard record has two customers over weeks 2 and 3 of 2030. Week 3 of "Nord" has an
 * inserted column and week 3 of "Syd" an inserted row (AC4). One weighing has no price and one has
 * the price 0 (AC3). In week 3 the customers have different prices for "Spinach" and "Basil".
 */
final class FictionalHarvestRecord {

    static final int YEAR = 2030;
    static final String NORTH = "Nord";
    static final String SOUTH = "Syd";
    static final String RESTAURANT_A = "Restaurant A";
    static final String RESTAURANT_B = "Restaurant B";
    static final LocalDate WEEK_2_MONDAY = LocalDate.of(2030, 1, 7);
    static final LocalDate WEEK_3_MONDAY = LocalDate.of(2030, 1, 14);

    private static final String FIRST_SHEET = "Uge 2 " + NORTH;
    private static final int TITLE_ROW = 1;
    private static final List<String> HEADERS =
            List.of("Uge", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag", "Afgrøde", "Pr. Kg.", "Ialt");
    private static final int NAME = 0;
    private static final int FIRST_DAY = 1;
    private static final int TOTAL = 7;
    private static final int PRICE = 8;
    private static final int AMOUNT = 9;

    private FictionalHarvestRecord() {}

    /** A category row, or a crop row with a price (or {@code null}) and grams Monday to Saturday. */
    record Row(String name, boolean category, String price, int[] grams) {

        static Row category(String name) {
            return new Row(name, true, null, new int[6]);
        }

        static Row crop(String name, String price, int... grams) {
            return new Row(name, false, price, IntStream.range(0, 6).map(day -> day < grams.length ? grams[day] : 0).toArray());
        }
    }

    /**
     * How a week sheet differs from the usual layout.
     *
     * @param insertedColumn the column index where an extra column is inserted, or -1
     * @param insertedRows extra rows inserted above the header row
     */
    record Layout(int insertedColumn, int insertedRows) {

        static final Layout USUAL = new Layout(-1, 0);
    }

    /** The standard record, written as {@code harvest-record.xlsx} with its settings file in the folder. */
    static Path writeStandard(Path folder) throws IOException {
        return writeStandard(folder, expectedJson());
    }

    /** As {@link #writeStandard(Path)}, with other control figures. */
    static Path writeStandard(Path folder, String expectedJson) throws IOException {
        TestWorkbook workbook = standardWorkbook();
        workbook.write(folder.resolve("harvest-record.xlsx"));
        return writeSettings(folder, "harvest-record.xlsx", expectedJson);
    }

    static TestWorkbook standardWorkbook() {
        TestWorkbook workbook = new TestWorkbook();
        weekSheet(workbook, FIRST_SHEET, Layout.USUAL, List.of(
                Row.category("Leaves"),
                Row.crop("Spinach", "100", 1_000, 0, 500),
                Row.crop("Kale, Red Russian", "60", 0, 2_000),
                Row.category("Herbs"),
                Row.crop("Basil", null, 0, 0, 0, 0, 300)));
        weekSheet(workbook, "Uge 2 " + SOUTH, Layout.USUAL, List.of(
                Row.category("Leaves"),
                Row.crop("Spinach", "100", 700),
                Row.crop("Kale, Red Russian", "0", 0, 0, 0, 1_500),
                Row.category("Herbs"),
                Row.crop("Basil", "200")));
        weekSheet(workbook, "Uge 3 " + NORTH, new Layout(1, 0), List.of(
                Row.category("Leaves"),
                Row.crop("Spinach", "120", 1_200),
                Row.crop("Kale, Red Russian", "60"),
                Row.category("Herbs"),
                Row.crop("Basil", "200", 0, 250)));
        weekSheet(workbook, "Uge 3 " + SOUTH, new Layout(-1, 1), List.of(
                Row.category("Leaves"),
                Row.crop("Spinach", "110", 0, 800),
                Row.crop("Kale, Red Russian", "60", 0, 0, 333),
                Row.category("Herbs"),
                Row.crop("Basil", "1", 5, 5)));
        workbook.sheet("Jan-Dec " + YEAR).value(1, 0, "Year overview").value(2, 0, "Spinach").value(2, 1, 99_999);
        return workbook;
    }

    /** The control figures of the standard record, worked out by hand. */
    static String expectedJson() {
        return expectedJson(12, 5_250, "464.00", "464.00", 3_343, "177.99", "178.00", 8_593, "641.99", "642.00");
    }

    static String expectedJson(
            int weighings,
            long gramsA, String unroundedA, String roundedA,
            long gramsB, String unroundedB, String roundedB,
            long total, String unrounded, String rounded) {
        return """
                {
                  "weighings": %d, "weighingsWithoutPrice": 2, "gramsWithoutPrice": 1800,
                  "weeks": "2030-W02 til 2030-W03", "crops": 3, "categories": 2,
                  "customers": {
                    "%s": { "grams": %d, "krUnrounded": "%s", "krRoundedPerWeighing": "%s" },
                    "%s": { "grams": %d, "krUnrounded": "%s", "krRoundedPerWeighing": "%s" }
                  },
                  "total": { "grams": %d, "krUnrounded": "%s", "krRoundedPerWeighing": "%s" }
                }
                """.formatted(weighings, RESTAURANT_A, gramsA, unroundedA, roundedA, RESTAURANT_B, gramsB, unroundedB,
                roundedB, total, unrounded, rounded);
    }

    static Path writeSettings(Path folder, String workbookFile, String expectedJson) throws IOException {
        Path settings = folder.resolve("import.json");
        Files.writeString(settings, """
                {
                  "_comment": "Fictional test data",
                  "file": "%s",
                  "customerSheets": { "%s": "%s", "%s": "%s" },
                  "expected": %s
                }
                """.formatted(workbookFile, NORTH, RESTAURANT_A, SOUTH, RESTAURANT_B, expectedJson));
        return settings;
    }

    /** Writes a week sheet in the farm's layout, with the crop names as formulas except in the first sheet. */
    static void weekSheet(TestWorkbook workbook, String name, Layout layout, List<Row> rows) {
        TestWorkbook.Sheet sheet = workbook.sheet(name);
        int shift = layout.insertedRows();
        sheet.value(TITLE_ROW, column(NAME, layout), "TEST FARM ØKO: 00000");
        for (int inserted = 1; inserted <= shift; inserted++) {
            sheet.value(TITLE_ROW + inserted, column(NAME, layout), "Inserted note " + inserted);
        }
        int headerRow = TITLE_ROW + 1 + shift;
        for (int header = 0; header < HEADERS.size(); header++) {
            sheet.value(headerRow, column(header, layout), header == NAME ? name : HEADERS.get(header));
        }
        if (layout.insertedColumn() >= 0) {
            sheet.value(headerRow, layout.insertedColumn(), "Note");
        }
        int rowNumber = headerRow + 1;
        BigDecimal revenue = BigDecimal.ZERO;
        for (Row row : rows) {
            writeName(sheet, name, rowNumber, column(NAME, layout), row.name());
            if (!row.category()) {
                revenue = revenue.add(writeCrop(sheet, rowNumber, layout, row));
            }
            rowNumber++;
        }
        sheet.value(rowNumber, column(TOTAL, layout), "Omsætning");
        sheet.formula(rowNumber, column(AMOUNT, layout), "SUM(J3:J" + (rowNumber - 1) + ")", revenue);
    }

    private static void writeName(TestWorkbook.Sheet sheet, String sheetName, int row, int column, String name) {
        if (sheetName.equals(FIRST_SHEET)) {
            sheet.value(row, column, name);
        } else {
            sheet.formula(row, column, "'" + FIRST_SHEET + "'!A" + row, name);
        }
    }

    /** Writes the grams, the total and the price of a crop row, and returns the row's amount. */
    private static BigDecimal writeCrop(TestWorkbook.Sheet sheet, int row, Layout layout, Row crop) {
        int total = 0;
        for (int day = 0; day < crop.grams().length; day++) {
            if (crop.grams()[day] != 0) {
                sheet.value(row, column(FIRST_DAY + day, layout), crop.grams()[day]);
                total += crop.grams()[day];
            }
        }
        sheet.formula(row, column(TOTAL, layout), "SUM(B" + row + ":G" + row + ")", total);
        BigDecimal price = crop.price() == null ? BigDecimal.ZERO : new BigDecimal(crop.price());
        if (crop.price() != null) {
            sheet.value(row, column(PRICE, layout), price);
        }
        BigDecimal amount = price.multiply(BigDecimal.valueOf(total)).divide(BigDecimal.valueOf(1000));
        sheet.formula(row, column(AMOUNT, layout), "H" + row + "*I" + row + "/1000", amount);
        return amount;
    }

    /** The column of a usual column, moved one to the right when a column is inserted before it. */
    private static int column(int usual, Layout layout) {
        return layout.insertedColumn() >= 0 && usual >= layout.insertedColumn() ? usual + 1 : usual;
    }
}
