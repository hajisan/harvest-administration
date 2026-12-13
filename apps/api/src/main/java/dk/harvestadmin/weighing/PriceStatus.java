package dk.harvestadmin.weighing;

/**
 * Whether a weighing has a price per kg (docs/design/data-model.md). A weighing without a valid
 * price on its day is still saved, marked "Mangler pris", and counts as 0 kr. until it gets one
 * (US-VE-01 AC5, US-VE-03).
 */
public enum PriceStatus {
    PRICED,
    MISSING
}
