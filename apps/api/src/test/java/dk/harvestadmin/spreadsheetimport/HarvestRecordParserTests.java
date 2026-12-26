package dk.harvestadmin.spreadsheetimport;

import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.NORTH;
import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.RESTAURANT_A;
import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.RESTAURANT_B;
import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.SOUTH;
import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.WEEK_2_MONDAY;
import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.WEEK_3_MONDAY;
import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.YEAR;
import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.Layout;
import dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.Row;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Reading the week sheets of a fictional harvest record (US-IM-01). */
class HarvestRecordParserTests {

    private static final Map<String, String> CUSTOMERS = Map.of(NORTH, RESTAURANT_A, SOUTH, RESTAURANT_B);

    @TempDir
    private Path folder;

    @Nested
    class TheStandardRecord {

        @Test
        void readsCategoriesAndCropsInTheOrderTheyFirstAppear() throws Exception {
            HarvestRecord record = parse(FictionalHarvestRecord.standardWorkbook());

            assertThat(record.categories()).containsExactly("Leaves", "Herbs");
            assertThat(record.cropCategories()).containsExactly(
                    Map.entry("Spinach", "Leaves"), Map.entry("Kale, Red Russian", "Leaves"), Map.entry("Basil", "Herbs"));
            assertThat(record.problems()).isEmpty();
            assertThat(record.warnings()).isEmpty();
        }

        @Test
        void readsEveryDayCellWithAWeightAsAWeighingOnItsDay() throws Exception {
            HarvestRecord record = parse(FictionalHarvestRecord.standardWorkbook());

            assertThat(record.weighings()).hasSize(12);
            assertThat(record.weighings().getFirst()).isEqualTo(new RecordedWeighing(
                    "Uge 2 Nord!B4", RESTAURANT_A, "Spinach", WEEK_2_MONDAY, 1_000, new BigDecimal("100")));
            assertThat(record.weighings())
                    .filteredOn(weighing -> weighing.crop().equals("Spinach") && weighing.customer().equals(RESTAURANT_A))
                    .extracting(RecordedWeighing::day)
                    .containsExactly(WEEK_2_MONDAY, WEEK_2_MONDAY.plusDays(2), WEEK_3_MONDAY);
            assertThat(record.firstDay()).contains(WEEK_2_MONDAY);
            assertThat(record.lastDay()).contains(WEEK_3_MONDAY.plusDays(2));
        }

        @Test
        void readsAPriceWithoutWeightToo() throws Exception {
            HarvestRecord record = parse(FictionalHarvestRecord.standardWorkbook());

            assertThat(record.weekPrices()).contains(
                    new WeekPrice("Basil", RESTAURANT_B, WEEK_2_MONDAY, new BigDecimal("200"), 0));
        }

        @Test
        void zeroPriceCountsAsMissingPrice() throws Exception {
            HarvestRecord record = parse(FictionalHarvestRecord.standardWorkbook());

            RecordedWeighing kale = record.weighings().stream()
                    .filter(weighing -> weighing.crop().startsWith("Kale") && weighing.grams() == 1_500)
                    .findFirst()
                    .orElseThrow();
            assertThat(kale.pricePerKg()).isNull();
            assertThat(record.weekPrices())
                    .noneMatch(price -> price.crop().startsWith("Kale") && price.monday().equals(WEEK_2_MONDAY)
                            && price.customer().equals(RESTAURANT_B));
        }

        @Test
        void leavesOutSheetsThatAreNotWeekSheets() throws Exception {
            HarvestRecord record = parse(FictionalHarvestRecord.standardWorkbook());

            assertThat(record.weekSheets()).hasSize(4);
            assertThat(record.ignoredSheets()).containsExactly("Jan-Dec " + YEAR);
        }
    }

    /** AC4. */
    @Nested
    class InsertedColumnsAndRows {

        @Test
        void weekSheetWithInsertedColumnIsRead() throws Exception {
            HarvestRecord record = parseOneSheet(new Layout(1, 0));

            assertThat(record.problems()).isEmpty();
            assertThat(record.weighings()).containsExactly(
                    new RecordedWeighing("Uge 3 Nord!C4", RESTAURANT_A, "Spinach", WEEK_3_MONDAY, 1_200, new BigDecimal("120")),
                    new RecordedWeighing("Uge 3 Nord!D6", RESTAURANT_A, "Basil", WEEK_3_MONDAY.plusDays(1), 250, null));
        }

        @Test
        void weekSheetWithInsertedRowIsRead() throws Exception {
            HarvestRecord record = parseOneSheet(new Layout(-1, 2));

            assertThat(record.problems()).isEmpty();
            assertThat(record.weighings()).containsExactly(
                    new RecordedWeighing("Uge 3 Nord!B6", RESTAURANT_A, "Spinach", WEEK_3_MONDAY, 1_200, new BigDecimal("120")),
                    new RecordedWeighing("Uge 3 Nord!C8", RESTAURANT_A, "Basil", WEEK_3_MONDAY.plusDays(1), 250, null));
        }

        @Test
        void columnInsertedBeforeTheNamesIsRead() throws Exception {
            HarvestRecord record = parseOneSheet(new Layout(0, 0));

            assertThat(record.problems()).isEmpty();
            assertThat(record.cropCategories()).containsKeys("Spinach", "Basil");
            assertThat(record.weighings()).extracting(RecordedWeighing::cell)
                    .containsExactly("Uge 3 Nord!C4", "Uge 3 Nord!D6");
        }

        private HarvestRecord parseOneSheet(Layout layout) throws Exception {
            TestWorkbook workbook = new TestWorkbook();
            FictionalHarvestRecord.weekSheet(workbook, "Uge 3 Nord", layout, List.of(
                    Row.category("Leaves"),
                    Row.crop("Spinach", "120", 1_200),
                    Row.category("Herbs"),
                    Row.crop("Basil", null, 0, 250)));
            return parse(workbook);
        }
    }

    @Nested
    class CellsTheImportCannotUse {

        @Test
        void weightOnACategoryRowIsLeftOutWithAWarning() throws Exception {
            TestWorkbook workbook = oneSheet(Row.crop("Spinach", "100", 1_000));
            workbook.sheet("Uge 2 Nord").value(3, 2, 40);

            HarvestRecord record = parse(workbook);

            assertThat(record.weighings()).hasSize(1);
            assertThat(record.warnings()).singleElement().asString()
                    .contains("Uge 2 Nord row 3", "category row \"Leaves\"", "C3=40");
            assertThat(record.problems()).isEmpty();
        }

        @Test
        void textInAWeightCellIsAProblem() throws Exception {
            TestWorkbook workbook = oneSheet(Row.crop("Spinach", "100", 1_000));
            workbook.sheet("Uge 2 Nord").value(4, 2, "1 kasse");

            assertThat(parse(workbook).problems()).singleElement().asString()
                    .isEqualTo("Uge 2 Nord!C4: \"1 kasse\" is not a number");
        }

        @Test
        void weightTypedAsTextWithADecimalCommaIsANumber() throws Exception {
            TestWorkbook workbook = oneSheet(Row.crop("Spinach", "100", 1_000));
            workbook.sheet("Uge 2 Nord").value(4, 2, "250,0");

            HarvestRecord record = parse(workbook);

            assertThat(record.problems()).isEmpty();
            assertThat(record.weighings()).extracting(RecordedWeighing::grams).containsExactly(1_000, 250);
        }

        @Test
        void gramsWithDecimalsAreAProblem() throws Exception {
            TestWorkbook workbook = oneSheet(Row.crop("Spinach", "100", 1_000));
            workbook.sheet("Uge 2 Nord").value(4, 2, new BigDecimal("2.5"));

            assertThat(parse(workbook).problems()).singleElement().asString()
                    .isEqualTo("Uge 2 Nord!C4: the weight 2.5 must be whole grams above 0");
        }

        @Test
        void negativeGramsAreAProblem() throws Exception {
            TestWorkbook workbook = oneSheet(Row.crop("Spinach", "100", 1_000));
            workbook.sheet("Uge 2 Nord").value(4, 2, -100);

            assertThat(parse(workbook).problems()).singleElement().asString().contains("Uge 2 Nord!C4");
        }

        @Test
        void priceWithThreeDecimalsIsAProblem() throws Exception {
            TestWorkbook workbook = oneSheet(Row.crop("Spinach", "33.333", 1_000));

            assertThat(parse(workbook).problems()).singleElement().asString()
                    .isEqualTo("Uge 2 Nord!I4: the price 33.333 must be above 0 with at most 2 decimals");
        }

        @Test
        void aCropTwiceInOneSheetIsAProblem() throws Exception {
            TestWorkbook workbook = oneSheet(Row.crop("Spinach", "100", 1_000), Row.crop("Spinach", "100", 0, 200));

            assertThat(parse(workbook).problems()).singleElement().asString()
                    .isEqualTo("Uge 2 Nord!A5: the crop \"Spinach\" is in the sheet twice");
        }

        @Test
        void aWeekSheetForAnUnknownCustomerIsAProblem() throws Exception {
            TestWorkbook workbook = new TestWorkbook();
            FictionalHarvestRecord.weekSheet(workbook, "Uge 2 Vest", Layout.USUAL, List.of(
                    Row.category("Leaves"), Row.crop("Spinach", "100", 1_000)));

            assertThat(parse(workbook).problems()).singleElement().asString()
                    .isEqualTo("Uge 2 Vest: no customer for the ending \"Vest\" in customerSheets");
        }

        @Test
        void aNameFormulaPointingAtAnEmptyCellIsNotACrop() throws Exception {
            TestWorkbook workbook = oneSheet(Row.crop("Spinach", "100", 1_000), Row.crop("Placeholder", null));
            workbook.sheet("Uge 2 Nord").formula(5, 0, "'Uge 1 Nord'!A5", 0);

            HarvestRecord record = parse(workbook);

            assertThat(record.cropCategories()).containsOnlyKeys("Spinach");
            assertThat(record.problems()).isEmpty();
        }

        private TestWorkbook oneSheet(Row... crops) {
            TestWorkbook workbook = new TestWorkbook();
            List<Row> rows = new ArrayList<>(List.of(Row.category("Leaves")));
            rows.addAll(List.of(crops));
            FictionalHarvestRecord.weekSheet(workbook, "Uge 2 Nord", Layout.USUAL, rows);
            return workbook;
        }
    }

    @Test
    void aYearInTheSheetNameIsUsedInsteadOfTheDefaultYear() throws Exception {
        TestWorkbook workbook = new TestWorkbook();
        FictionalHarvestRecord.weekSheet(workbook, "Uge 1 2031 Nord", Layout.USUAL, List.of(
                Row.category("Leaves"), Row.crop("Spinach", "100", 1_000)));

        assertThat(parse(workbook).weighings()).extracting(RecordedWeighing::day)
                .containsExactly(LocalDate.of(2030, 12, 30));
    }

    private HarvestRecord parse(TestWorkbook workbook) throws Exception {
        Path file = folder.resolve("record.xlsx");
        workbook.write(file);
        return HarvestRecordParser.parse(WorkbookReader.read(file), CUSTOMERS, YEAR);
    }
}
