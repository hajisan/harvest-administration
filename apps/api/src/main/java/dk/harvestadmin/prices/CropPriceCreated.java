package dk.harvestadmin.prices;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Published inside the transaction that creates a default price, so weighings missing a price on
 * the days it covers can get it (BR-04, US-VE-03 AC2). An event rather than a call, because
 * weighing already asks prices for the price on a day, and prices must not depend on weighing
 * (ADR-0009: no cycles between packages).
 *
 * @param lastDay the last day the price covers, or {@code null} while it has no end
 */
public record CropPriceCreated(
        UUID organisationId, UUID cropId, LocalDate firstDay, LocalDate lastDay, BigDecimal pricePerKg) {}
