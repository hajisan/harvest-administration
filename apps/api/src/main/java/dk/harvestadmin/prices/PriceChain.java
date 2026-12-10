package dk.harvestadmin.prices;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

/**
 * The default prices of one crop as a chain of periods: a price is valid from its first day until
 * the day before the next price starts (US-PR-01 AC2). It decides how the neighbours of a new or
 * deleted price change, so the service only has to save them in the right order.
 */
final class PriceChain {

    private final List<CropPrice> prices;

    PriceChain(List<CropPrice> pricesOfOneCrop) {
        this.prices = pricesOfOneCrop.stream()
                .sorted(Comparator.comparing(CropPrice::getValidFrom))
                .toList();
    }

    /**
     * The price that started before the day and is still valid on it. A new price from the day
     * ends it the day before. A price that starts on the day itself is not returned: a second
     * price on the same day is an overlap, which the database rejects (AC3).
     */
    Optional<CropPrice> endedBy(LocalDate firstDay) {
        return prices.stream()
                .filter(price -> price.getValidFrom().isBefore(firstDay) && price.covers(firstDay))
                .findFirst();
    }

    /** The last day of a new price from the day: the day before the next price, or none. */
    Optional<LocalDate> lastDayOfNewPrice(LocalDate firstDay) {
        return prices.stream()
                .map(CropPrice::getValidFrom)
                .filter(start -> start.isAfter(firstDay))
                .findFirst()
                .map(start -> start.minusDays(1));
    }

    /**
     * The price that ends the day before the given price starts. When the given price is deleted,
     * this one takes over its period, so deleting a price undoes adding it.
     */
    Optional<CropPrice> before(CropPrice price) {
        LocalDate dayBefore = price.getValidFrom().minusDays(1);
        return prices.stream()
                .filter(candidate -> dayBefore.equals(candidate.getValidTo()))
                .findFirst();
    }
}
