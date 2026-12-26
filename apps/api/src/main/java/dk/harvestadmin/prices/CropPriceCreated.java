package dk.harvestadmin.prices;

import dk.harvestadmin.auth.AuthenticatedUser;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Published inside the transaction that creates a default price, so weighings missing a price on
 * the days it covers can get it (BR-04, US-VE-03 AC2). An event rather than a call, because
 * weighing already asks prices for the price on a day, and prices must not depend on weighing
 * (ADR-0009: no cycles between packages).
 *
 * <p>A customer with its own price on a day keeps it: the listener asks
 * {@link PriceLookupService#priceFor} for each weighing, as the administrator who created the
 * price, so the rule "customer price before default price" lives in one place (US-PR-03).
 *
 * @param admin the administrator who created the price
 * @param lastDay the last day the price covers, or {@code null} while it has no end
 */
public record CropPriceCreated(
        AuthenticatedUser admin, UUID cropId, LocalDate firstDay, LocalDate lastDay, BigDecimal pricePerKg) {}
