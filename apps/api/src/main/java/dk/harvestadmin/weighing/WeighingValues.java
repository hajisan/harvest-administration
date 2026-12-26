package dk.harvestadmin.weighing;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * The values of a weighing that a correction or a new price can change, as stored before and after
 * each change in its history (US-VE-02, BR-10). The day, the source and the order line never change.
 */
record WeighingValues(
        UUID cropId,
        UUID customerId,
        UUID containerId,
        int containerCount,
        int tareGramsEach,
        int grossGrams,
        int netGrams,
        BigDecimal pricePerKg,
        PriceStatus priceStatus) {

    /** What the values came to in kr., by the same rule as {@link Weighing#amount()}. */
    BigDecimal amount() {
        return Weighing.amountOf(netGrams, pricePerKg);
    }

    /** 45 and 45.00 are the same price, so a value read back from JSON equals the one stored. */
    boolean sameAs(WeighingValues other) {
        return withoutPriceScale().equals(other.withoutPriceScale());
    }

    private WeighingValues withoutPriceScale() {
        return new WeighingValues(
                cropId,
                customerId,
                containerId,
                containerCount,
                tareGramsEach,
                grossGrams,
                netGrams,
                pricePerKg == null ? null : pricePerKg.stripTrailingZeros(),
                priceStatus);
    }
}
