package dk.harvestadmin.deliveryfees;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * A day with at least one weighing for the customer, a delivery (D6), and whether the delivery fee
 * is set for it (US-PR-07 AC3). {@code amount} is the rate valid on the day, or null before the
 * first rate, when the fee cannot be set.
 */
public record DeliveryDay(LocalDate day, boolean feeSet, BigDecimal amount) {

    /** Whether the statement charges the fee for the day. */
    public boolean charged() {
        return feeSet && amount != null;
    }
}
