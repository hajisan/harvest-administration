package dk.harvestadmin.spreadsheetimport;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The settings file the operator gives the import (US-IM-01). It is kept with the spreadsheet,
 * outside the repository, because it names the customers and holds the control figures:
 *
 * <pre>{@code
 * {
 *   "file": "harvest-record.xlsx",
 *   "customerSheets": { "Nord": "Restaurant A", "Syd": "Restaurant B" },
 *   "expected": {
 *     "weighings": 0, "weighingsWithoutPrice": 0, "gramsWithoutPrice": 0, "crops": 0, "categories": 0,
 *     "customers": { "Restaurant A": { "grams": 0, "krUnrounded": "0.00", "krRoundedPerWeighing": "0.00" } },
 *     "total": { "grams": 0, "krUnrounded": "0.00", "krRoundedPerWeighing": "0.00" }
 *   }
 * }
 * }</pre>
 *
 * <p>{@code file} is found next to the settings file. {@code customerSheets} gives the customer of
 * each week sheet name ending. {@code expected} holds the counts read from the sheet and the totals
 * the import must reach (AC2). Other keys are ignored.
 *
 * @param workbook the spreadsheet
 * @param customerSheets the customer name for each sheet name ending, in the file's order
 */
record ImportSettings(Path workbook, Map<String, String> customerSheets, Expected expected) {

    /** The control figures. Counts are compared with what is read from the sheet. */
    record Expected(
            int weighings,
            int weighingsWithoutPrice,
            long gramsWithoutPrice,
            int crops,
            int categories,
            Map<String, ExpectedTotal> customers,
            ExpectedTotal total) {}

    /** Grams and kr., unrounded as in the sheet, and with each weighing rounded to øre (BR-06). */
    record ExpectedTotal(long grams, BigDecimal krUnrounded, BigDecimal krRoundedPerWeighing) {}

    /** The settings file could not be used. The message says which key is wrong. */
    static class InvalidSettingsException extends RuntimeException {

        InvalidSettingsException(String message) {
            super(message);
        }
    }

    static ImportSettings read(Path settingsFile) throws IOException {
        JsonNode root;
        try {
            root = new ObjectMapper().readTree(Files.readString(settingsFile));
        } catch (JacksonException e) {
            throw new InvalidSettingsException(settingsFile + " is not valid JSON: " + e.getOriginalMessage());
        }
        Path directory = settingsFile.toAbsolutePath().getParent();
        Path workbook = directory.resolve(text(root, "file"));
        Map<String, String> customerSheets = new LinkedHashMap<>();
        object(root, "customerSheets").properties().forEach(entry -> customerSheets.put(
                entry.getKey(), text(object(root, "customerSheets"), entry.getKey())));
        if (customerSheets.isEmpty()) {
            throw new InvalidSettingsException("customerSheets names no customer");
        }
        JsonNode expected = object(root, "expected");
        Map<String, ExpectedTotal> customers = new LinkedHashMap<>();
        JsonNode expectedCustomers = object(expected, "customers");
        for (String customer : customerSheets.values()) {
            customers.put(customer, total(object(expectedCustomers, customer)));
        }
        return new ImportSettings(
                workbook,
                customerSheets,
                new Expected(
                        (int) whole(expected, "weighings"),
                        (int) whole(expected, "weighingsWithoutPrice"),
                        whole(expected, "gramsWithoutPrice"),
                        (int) whole(expected, "crops"),
                        (int) whole(expected, "categories"),
                        customers,
                        total(object(expected, "total"))));
    }

    private static ExpectedTotal total(JsonNode node) {
        return new ExpectedTotal(
                whole(node, "grams"), decimal(node, "krUnrounded"), decimal(node, "krRoundedPerWeighing"));
    }

    private static JsonNode object(JsonNode parent, String key) {
        JsonNode node = parent.get(key);
        if (node == null || !node.isObject()) {
            throw new InvalidSettingsException("\"" + key + "\" is missing or not an object");
        }
        return node;
    }

    private static String text(JsonNode parent, String key) {
        JsonNode node = parent.get(key);
        if (node == null || !node.isString() || node.asString().isBlank()) {
            throw new InvalidSettingsException("\"" + key + "\" is missing or not a text");
        }
        return node.asString().strip();
    }

    private static long whole(JsonNode parent, String key) {
        JsonNode node = parent.get(key);
        if (node == null || !node.isIntegralNumber()) {
            throw new InvalidSettingsException("\"" + key + "\" is missing or not a whole number");
        }
        return node.asLong();
    }

    /** An amount, written as a number or as text such as "1234.50" so no decimals are lost. */
    private static BigDecimal decimal(JsonNode parent, String key) {
        JsonNode node = parent.get(key);
        try {
            if (node != null && node.isNumber()) {
                return node.decimalValue();
            }
            if (node != null && node.isString()) {
                return new BigDecimal(node.asString().strip());
            }
        } catch (NumberFormatException e) {
            // Reported below.
        }
        throw new InvalidSettingsException("\"" + key + "\" is missing or not an amount");
    }
}
