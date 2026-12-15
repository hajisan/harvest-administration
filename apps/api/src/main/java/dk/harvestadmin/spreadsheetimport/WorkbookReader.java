package dk.harvestadmin.spreadsheetimport;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.MathContext;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.dhatim.fastexcel.reader.Cell;
import org.dhatim.fastexcel.reader.ReadableWorkbook;
import org.dhatim.fastexcel.reader.Row;
import org.dhatim.fastexcel.reader.Sheet;

/**
 * Reads the values of every sheet in an xlsx workbook (US-IM-01). Formulas are not calculated: a
 * formula cell gives the value Excel saved with the file, which is what the farm sees in the sheet.
 */
final class WorkbookReader {

    /**
     * Excel shows numbers with 15 significant digits but may save more, e.g. 33.299999999999997 for
     * 33.3. Rounding to 15 gives back the number the farm typed.
     */
    private static final MathContext EXCEL_PRECISION = new MathContext(15);

    private WorkbookReader() {}

    static List<WorkbookSheet> read(Path file) throws IOException {
        List<WorkbookSheet> sheets = new ArrayList<>();
        try (InputStream in = Files.newInputStream(file);
                ReadableWorkbook workbook = new ReadableWorkbook(in)) {
            for (Sheet sheet : workbook.getSheets().toList()) {
                sheets.add(new WorkbookSheet(sheet.getName(), rowsOf(sheet)));
            }
        }
        return sheets;
    }

    private static List<WorkbookSheet.Row> rowsOf(Sheet sheet) throws IOException {
        List<WorkbookSheet.Row> rows = new ArrayList<>();
        try (Stream<Row> stream = sheet.openStream()) {
            for (Row row : stream.toList()) {
                Map<Integer, Object> cells = new HashMap<>();
                for (Cell cell : row) {
                    Object value = cell == null ? null : valueOf(cell.getValue());
                    if (value != null) {
                        cells.put(cell.getColumnIndex(), value);
                    }
                }
                if (!cells.isEmpty()) {
                    rows.add(new WorkbookSheet.Row(row.getRowNum(), cells));
                }
            }
        }
        return rows;
    }

    /** Text with its spaces collapsed, numbers as typed, and nothing for an empty cell. */
    private static Object valueOf(Object value) {
        if (value instanceof BigDecimal number) {
            BigDecimal typed = number.round(EXCEL_PRECISION).stripTrailingZeros();
            return typed.scale() < 0 ? typed.setScale(0) : typed;
        }
        if (value == null) {
            return null;
        }
        String text = String.join(" ", value.toString().strip().split("\\s+"));
        return text.isEmpty() ? null : text;
    }
}
