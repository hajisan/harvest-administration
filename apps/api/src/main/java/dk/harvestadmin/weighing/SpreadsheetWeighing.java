package dk.harvestadmin.weighing;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * One day cell of the farm's spreadsheet: the net grams of a crop for a customer on a day, and the
 * price per kg typed in the sheet for that week, or {@code null} if it has none (US-IM-01).
 */
public record SpreadsheetWeighing(
        UUID cropId, UUID customerId, LocalDate weighedOn, int netGrams, BigDecimal pricePerKg) {}
