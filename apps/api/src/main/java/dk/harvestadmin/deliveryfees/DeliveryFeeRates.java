package dk.harvestadmin.deliveryfees;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

/**
 * An organisation's delivery fee rates in date order, and the rule for which one a delivery uses
 * (US-PR-07 AC1): the rate valid on the delivery day, i.e. the latest that starts on or before it.
 * The day the fee was set does not matter, so a fee set afterwards for an earlier day still gets that
 * day's amount, and a rate saved from a past date reaches the fees already set from that date.
 */
record DeliveryFeeRates(List<Rate> rates) {

    /** One amount from a date. */
    record Rate(LocalDate validFrom, BigDecimal amount) {}

    DeliveryFeeRates {
        rates = rates.stream().sorted(Comparator.comparing(Rate::validFrom)).toList();
    }

    /** The amount on the day, or empty before the first rate. */
    Optional<BigDecimal> amountOn(LocalDate day) {
        BigDecimal amount = null;
        for (Rate rate : rates) {
            if (rate.validFrom().isAfter(day)) {
                break;
            }
            amount = rate.amount();
        }
        return Optional.ofNullable(amount);
    }
}
