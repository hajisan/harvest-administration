package dk.harvestadmin.overview;

import dk.harvestadmin.weighing.PeriodTotal;
import java.math.BigDecimal;

/**
 * Weighings added up: how many, their net grams, their amount in kr. and how many of them, and how
 * many grams, are missing a price. The amount is already the sum of amounts rounded per weighing
 * (BR-06), so adding totals never rounds again.
 */
record Totals(int weighings, long netGrams, BigDecimal amount, int missingPriceWeighings, long missingPriceGrams) {

    static final Totals NONE = new Totals(0, 0, BigDecimal.ZERO.setScale(2), 0, 0);

    static Totals of(PeriodTotal total) {
        return new Totals(
                total.weighings(),
                total.netGrams(),
                total.amount(),
                total.missingPriceWeighings(),
                total.missingPriceGrams());
    }

    Totals plus(Totals other) {
        return new Totals(
                weighings + other.weighings,
                netGrams + other.netGrams,
                amount.add(other.amount),
                missingPriceWeighings + other.missingPriceWeighings,
                missingPriceGrams + other.missingPriceGrams);
    }
}
