package dk.harvestadmin.spreadsheetimport;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * The values of one sheet of a workbook, as the import reads them. A formula cell holds the value
 * Excel saved with it, e.g. a crop name taken from the first week sheet. Empty cells are left out.
 *
 * @param rows the rows that have at least one value, in order
 */
record WorkbookSheet(String name, List<Row> rows) {

    /**
     * One row of a sheet.
     *
     * @param number the row number as Excel shows it, from 1
     * @param cells the values by column index, from 0: a {@link String} or a {@link BigDecimal}
     */
    record Row(int number, Map<Integer, Object> cells) {

        Row {
            cells = Map.copyOf(cells);
        }

        /** The value in the column, or {@code null} if the cell is empty. */
        Object value(int column) {
            return cells.get(column);
        }

        boolean isEmpty(int column) {
            return !cells.containsKey(column);
        }

        /** The value in the column as text, or an empty string if the cell is empty. */
        String text(int column) {
            Object value = cells.get(column);
            if (value instanceof BigDecimal number) {
                return number.toPlainString();
            }
            return value == null ? "" : (String) value;
        }

        /** The cell's address as Excel writes it, e.g. {@code C12}, so the operator can find it. */
        String address(int column) {
            return columnLetters(column) + number;
        }
    }

    /** A, B ... Z, AA, AB ... for the column index from 0. */
    static String columnLetters(int column) {
        StringBuilder letters = new StringBuilder();
        for (int rest = column + 1; rest > 0; rest = (rest - 1) / 26) {
            letters.insert(0, (char) ('A' + (rest - 1) % 26));
        }
        return letters.toString();
    }
}
