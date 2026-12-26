package dk.harvestadmin.prices;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

/**
 * The prices of one chain as periods: the default prices of one crop, or the prices of one crop
 * for one customer. A price is valid from its first day until the day before the next price starts
 * (US-PR-01 AC2), or until its own last day. It decides how the neighbours of a new or deleted price
 * change, so the services only have to save them in the right order.
 */
final class PriceChain<P extends PricePeriod> {

    private final List<P> prices;

    PriceChain(List<P> pricesOfOneChain) {
        this.prices = pricesOfOneChain.stream()
                .sorted(Comparator.comparing(PricePeriod::getValidFrom))
                .toList();
    }

    /**
     * The price that started before the day and is still valid on it. A new price from the day
     * ends it the day before. A price that starts on the day itself is not returned: a second
     * price on the same day is an overlap, which the database rejects (AC3).
     */
    Optional<P> endedBy(LocalDate firstDay) {
        return prices.stream()
                .filter(price -> price.getValidFrom().isBefore(firstDay) && price.covers(firstDay))
                .findFirst();
    }

    /** The last day of a new price from the day: the day before the next price, or none. */
    Optional<LocalDate> lastDayOfNewPrice(LocalDate firstDay) {
        return prices.stream()
                .map(PricePeriod::getValidFrom)
                .filter(start -> start.isAfter(firstDay))
                .findFirst()
                .map(start -> start.minusDays(1));
    }

    /**
     * The price that ends the day before the given price starts. When the given price is deleted,
     * this one takes over its period, so deleting a price undoes adding it.
     */
    Optional<P> before(P price) {
        LocalDate dayBefore = price.getValidFrom().minusDays(1);
        return prices.stream()
                .filter(candidate -> dayBefore.equals(candidate.getValidTo()))
                .findFirst();
    }
}
