package dk.harvestadmin.weighing;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * One customer's weighings in a period (US-OV-01): how many, their net grams and their amount, each
 * weighing rounded to øre before they are added up (BR-06). A weighing missing a price or marked
 * free counts in grams but as 0 kr. The weighings missing a price are also counted on their own, so
 * the overview can say how much is waiting for a price.
 */
public record PeriodTotal(
        UUID customerId,
        int weighings,
        long netGrams,
        BigDecimal amount,
        int missingPriceWeighings,
        long missingPriceGrams) {

    /**
     * This total and another one of the same customer together. The amounts are already rounded per
     * weighing, so adding them never rounds again (BR-06).
     */
    public PeriodTotal plus(PeriodTotal other) {
        if (!customerId.equals(other.customerId)) {
            throw new IllegalArgumentException("Only one customer's totals are added up");
        }
        return new PeriodTotal(
                customerId,
                weighings + other.weighings,
                netGrams + other.netGrams,
                amount.add(other.amount),
                missingPriceWeighings + other.missingPriceWeighings,
                missingPriceGrams + other.missingPriceGrams);
    }
}
