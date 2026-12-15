package dk.harvestadmin.weighing;

import java.math.BigDecimal;

/**
 * What importing a spreadsheet cell did (US-IM-01). A cell that was imported before is not created
 * again (AC5). If its weight or price has changed since, the stored values are returned, so the
 * import can show both and stop.
 */
public record SpreadsheetWeighingResult(Outcome outcome, int storedNetGrams, BigDecimal storedPricePerKg) {

    public enum Outcome {
        CREATED,
        ALREADY_IMPORTED,
        CHANGED_SINCE_IMPORT
    }
}
