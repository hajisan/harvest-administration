package dk.harvestadmin.prices;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * A default price period derived from the farm's spreadsheet (US-IM-01). Both days are included,
 * and a period without a last day is valid until a new price starts.
 */
public record ImportedPrice(LocalDate validFrom, LocalDate validTo, BigDecimal pricePerKg) {}
