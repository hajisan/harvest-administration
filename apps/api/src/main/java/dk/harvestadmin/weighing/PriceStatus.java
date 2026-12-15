package dk.harvestadmin.weighing;

/**
 * Whether a weighing has a price per kg (docs/design/data-model.md). A weighing without a valid
 * price on its day is still saved, marked "Mangler pris", and counts as 0 kr. until it gets one or
 * is marked free (US-VE-01 AC5, US-VE-03).
 */
public enum PriceStatus {
    PRICED,
    MISSING,
    /** Free on purpose, e.g. a sample: 0 kr. without a price, and no longer missing one (US-VE-03 AC3). */
    FREE
}
