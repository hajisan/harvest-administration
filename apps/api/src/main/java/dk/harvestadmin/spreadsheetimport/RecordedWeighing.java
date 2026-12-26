package dk.harvestadmin.spreadsheetimport;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * A day cell with a weight in a week sheet: the grams of a crop for a customer on a day, and the
 * price per kg typed on the crop's row for the week.
 *
 * @param cell where the weight is, e.g. {@code Uge 12 Nord!C14}
 * @param pricePerKg the price, or {@code null} if the row has none or 0
 */
record RecordedWeighing(
        String cell, String customer, String crop, LocalDate day, int grams, BigDecimal pricePerKg) {}
