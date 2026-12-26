package dk.harvestadmin.spreadsheetimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Reading an xlsx workbook as Excel saves it (US-IM-01). */
class WorkbookReaderTests {

    @TempDir
    private Path folder;

    @Test
    void formulaCellIsReadWithItsSavedValue() throws Exception {
        TestWorkbook workbook = new TestWorkbook();
        workbook.sheet("Uge 2 Nord").value(3, 0, "Spinach");
        workbook.sheet("Uge 3 Nord")
                .formula(3, 0, "'Uge 2 Nord'!A3", "Spinach")
                .formula(3, 7, "SUM(B3:G3)", 1_250);

        WorkbookSheet.Row row = read(workbook).get(1).rows().getFirst();

        assertThat(row.value(0)).isEqualTo("Spinach");
        assertThat(row.value(7)).isEqualTo(new BigDecimal("1250"));
    }

    @Test
    void textFromTheSharedStringsTableIsReadWithItsSpacesCollapsed() throws Exception {
        TestWorkbook workbook = new TestWorkbook();
        workbook.sheet("Sheet").value(1, 0, "  Kale,   Red Russian ").value(1, 1, "Kale,   Red Russian");

        WorkbookSheet.Row row = read(workbook).getFirst().rows().getFirst();

        assertThat(row.value(0)).isEqualTo("Kale, Red Russian");
        assertThat(row.value(1)).isEqualTo("Kale, Red Russian");
    }

    @Test
    void numberSavedWithMoreDigitsIsReadAsTyped() throws Exception {
        TestWorkbook workbook = new TestWorkbook();
        workbook.sheet("Sheet").value(1, 0, new BigDecimal("33.299999999999997")).value(1, 1, new BigDecimal("1500.0"));

        WorkbookSheet.Row row = read(workbook).getFirst().rows().getFirst();

        assertThat(row.value(0)).isEqualTo(new BigDecimal("33.3"));
        assertThat(row.value(1)).isEqualTo(new BigDecimal("1500"));
    }

    @Test
    void rowsKeepTheirNumberAndEmptyCellsAreLeftOut() throws Exception {
        TestWorkbook workbook = new TestWorkbook();
        workbook.sheet("Sheet").value(2, 0, "Leaves").value(5, 3, 700);

        List<WorkbookSheet.Row> rows = read(workbook).getFirst().rows();

        assertThat(rows).extracting(WorkbookSheet.Row::number).containsExactly(2, 5);
        assertThat(rows.get(1).isEmpty(0)).isTrue();
        assertThat(rows.get(1).address(3)).isEqualTo("D5");
    }

    @Test
    void sheetsKeepTheirNamesAndOrder() throws Exception {
        TestWorkbook workbook = new TestWorkbook();
        workbook.sheet("Uge 2 Nord").value(1, 0, "x");
        workbook.sheet("Jan-Dec").value(1, 0, "y");

        assertThat(read(workbook)).extracting(WorkbookSheet::name).containsExactly("Uge 2 Nord", "Jan-Dec");
    }

    @Test
    void columnLettersGoPastZ() {
        assertThat(WorkbookSheet.columnLetters(0)).isEqualTo("A");
        assertThat(WorkbookSheet.columnLetters(25)).isEqualTo("Z");
        assertThat(WorkbookSheet.columnLetters(26)).isEqualTo("AA");
        assertThat(WorkbookSheet.columnLetters(27)).isEqualTo("AB");
    }

    private List<WorkbookSheet> read(TestWorkbook workbook) throws Exception {
        Path file = folder.resolve("test.xlsx");
        workbook.write(file);
        return WorkbookReader.read(file);
    }
}
