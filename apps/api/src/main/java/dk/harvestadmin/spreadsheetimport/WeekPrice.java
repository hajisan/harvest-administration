package dk.harvestadmin.spreadsheetimport;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * The price per kg typed on a crop's row in a week sheet, and how many grams the row has that week.
 * A row may have a price without any weight.
 *
 * @param monday the first day of the week
 */
record WeekPrice(String crop, String customer, LocalDate monday, BigDecimal pricePerKg, long grams) {}
