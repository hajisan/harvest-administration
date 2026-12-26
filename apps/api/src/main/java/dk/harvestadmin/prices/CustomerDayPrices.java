package dk.harvestadmin.prices;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * One customer's price per kg for a set of crops on each day of a run of days, e.g. a kitchen's
 * order week (US-PR-02). Built from the price periods that overlap the days, so a week costs two
 * queries instead of two per crop and day. Each day is chosen with {@link ValidPrice#choose}, the
 * same rule as {@link PriceLookupService#priceFor}.
 */
public final class CustomerDayPrices {

    private final Map<UUID, List<CustomerPrice>> ownByCrop;
    private final Map<UUID, List<CropPrice>> defaultByCrop;

    CustomerDayPrices(List<CustomerPrice> ownPrices, List<CropPrice> defaultPrices) {
        ownByCrop = ownPrices.stream().collect(Collectors.groupingBy(PricePeriod::getCropId));
        defaultByCrop = defaultPrices.stream().collect(Collectors.groupingBy(PricePeriod::getCropId));
    }

    /** The price per kg for the crop on the day, or empty if the crop has no price for the customer then. */
    public Optional<BigDecimal> pricePerKgOn(UUID cropId, LocalDate day) {
        return ValidPrice.choose(covering(ownByCrop, cropId, day), covering(defaultByCrop, cropId, day))
                .map(ValidPrice::pricePerKg);
    }

    /** At most one period covers the day, because the periods of one chain never overlap. */
    private static <P extends PricePeriod> Optional<BigDecimal> covering(
            Map<UUID, List<P>> byCrop, UUID cropId, LocalDate day) {
        return byCrop.getOrDefault(cropId, List.of()).stream()
                .filter(price -> price.covers(day))
                .findFirst()
                .map(PricePeriod::getPricePerKg);
    }
}
