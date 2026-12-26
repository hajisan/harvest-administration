package dk.harvestadmin.prices;

import dk.harvestadmin.auth.AuthenticatedUser;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Published inside the transaction that creates a customer price, so the customer's weighings
 * missing a price on the days it covers can get it (BR-04, US-PR-03). Other customers' weighings are
 * not touched. An event for the same reason as {@link CropPriceCreated}.
 *
 * @param admin the administrator who created the price
 * @param lastDay the last day the price covers, or {@code null} while it has no end
 */
public record CustomerPriceCreated(
        AuthenticatedUser admin,
        UUID cropId,
        UUID customerId,
        LocalDate firstDay,
        LocalDate lastDay,
        BigDecimal pricePerKg) {}
