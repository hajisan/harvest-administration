package dk.harvestadmin.spreadsheetimport;

import java.io.IOException;
import java.io.OutputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Writes a small xlsx workbook for tests, directly as the zip of XML files Excel saves, so the tests
 * need no library to write spreadsheets. Text goes in the shared strings table as Excel does it, and
 * a formula cell is saved with its formula and the value Excel calculated, which is what the import
 * reads.
 */
final class TestWorkbook {

    private final Map<String, Sheet> sheets = new LinkedHashMap<>();

    /** The sheet with the name, created empty the first time. */
    Sheet sheet(String name) {
        return sheets.computeIfAbsent(name, Sheet::new);
    }

    /** A sheet's cells by row number from 1 and column index from 0. */
    static final class Sheet {

        private final String name;
        private final TreeMap<Integer, TreeMap<Integer, Cell>> rows = new TreeMap<>();

        private Sheet(String name) {
            this.name = name;
        }

        /** A typed value: text, or a number such as an int or a {@link BigDecimal}. */
        Sheet value(int row, int column, Object value) {
            return put(row, column, new Cell(null, value));
        }

        /** A formula and the value Excel saved with it. */
        Sheet formula(int row, int column, String formula, Object savedValue) {
            return put(row, column, new Cell(formula, savedValue));
        }

        private Sheet put(int row, int column, Cell cell) {
            rows.computeIfAbsent(row, number -> new TreeMap<>()).put(column, cell);
            return this;
        }
    }

    private record Cell(String formula, Object value) {}

    void write(Path file) throws IOException {
        List<String> sharedStrings = new ArrayList<>();
        try (OutputStream out = Files.newOutputStream(file);
                ZipOutputStream zip = new ZipOutputStream(out)) {
            entry(zip, "[Content_Types].xml", contentTypes());
            entry(zip, "_rels/.rels", """
                    <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
                    </Relationships>""");
            entry(zip, "xl/workbook.xml", workbook());
            entry(zip, "xl/_rels/workbook.xml.rels", workbookRelationships());
            int index = 1;
            for (Sheet sheet : sheets.values()) {
                entry(zip, "xl/worksheets/sheet" + index++ + ".xml", sheetXml(sheet, sharedStrings));
            }
            entry(zip, "xl/sharedStrings.xml", sharedStringsXml(sharedStrings));
        }
    }

    private String contentTypes() {
        StringBuilder xml = new StringBuilder("""
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                <Default Extension="xml" ContentType="application/xml"/>
                <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
                <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
                """);
        for (int i = 1; i <= sheets.size(); i++) {
            xml.append("<Override PartName=\"/xl/worksheets/sheet").append(i).append(".xml\" ContentType=\"")
                    .append("application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>\n");
        }
        return xml.append("</Types>").toString();
    }

    private String workbook() {
        StringBuilder xml = new StringBuilder("""
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" \
                xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>""");
        int index = 1;
        for (Sheet sheet : sheets.values()) {
            xml.append("<sheet name=\"").append(escaped(sheet.name)).append("\" sheetId=\"").append(index)
                    .append("\" r:id=\"rId").append(index).append("\"/>");
            index++;
        }
        return xml.append("</sheets></workbook>").toString();
    }

    private String workbookRelationships() {
        StringBuilder xml = new StringBuilder("""
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">""");
        int index = 1;
        for (; index <= sheets.size(); index++) {
            xml.append("<Relationship Id=\"rId").append(index)
                    .append("\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\"")
                    .append(" Target=\"worksheets/sheet").append(index).append(".xml\"/>");
        }
        xml.append("<Relationship Id=\"rId").append(index)
                .append("\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings\"")
                .append(" Target=\"sharedStrings.xml\"/>");
        return xml.append("</Relationships>").toString();
    }

    private static String sheetXml(Sheet sheet, List<String> sharedStrings) {
        StringBuilder xml = new StringBuilder("""
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>""");
        sheet.rows.forEach((rowNumber, cells) -> {
            xml.append("<row r=\"").append(rowNumber).append("\">");
            cells.forEach((column, cell) -> xml.append(cellXml(
                    WorkbookSheet.columnLetters(column) + rowNumber, cell, sharedStrings)));
            xml.append("</row>");
        });
        return xml.append("</sheetData></worksheet>").toString();
    }

    private static String cellXml(String reference, Cell cell, List<String> sharedStrings) {
        String text = cell.value() instanceof String string ? string : null;
        String number = text == null ? new BigDecimal(cell.value().toString()).toPlainString() : null;
        if (cell.formula() != null) {
            // A formula giving text is saved with the type "str", one giving a number without a type.
            return "<c r=\"" + reference + "\"" + (text != null ? " t=\"str\"" : "") + "><f>" + escaped(cell.formula())
                    + "</f><v>" + (text != null ? escaped(text) : number) + "</v></c>";
        }
        if (text != null) {
            if (!sharedStrings.contains(text)) {
                sharedStrings.add(text);
            }
            return "<c r=\"" + reference + "\" t=\"s\"><v>" + sharedStrings.indexOf(text) + "</v></c>";
        }
        return "<c r=\"" + reference + "\"><v>" + number + "</v></c>";
    }

    private static String sharedStringsXml(List<String> sharedStrings) {
        StringBuilder xml = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n"
                + "<sst xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" count=\""
                + sharedStrings.size() + "\" uniqueCount=\"" + sharedStrings.size() + "\">");
        sharedStrings.forEach(text -> xml.append("<si><t>").append(escaped(text)).append("</t></si>"));
        return xml.append("</sst>").toString();
    }

    private static void entry(ZipOutputStream zip, String name, String content) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(content.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    private static String escaped(String text) {
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
