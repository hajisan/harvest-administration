package dk.harvestadmin.weighing;

import dk.harvestadmin.prices.CropPriceCreated;
import dk.harvestadmin.prices.CustomerPriceCreated;
import dk.harvestadmin.prices.PriceLookupService;
import dk.harvestadmin.prices.ValidPrice;
import java.time.LocalDate;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Gives a new price to the weighings that are missing a price on the days it covers (BR-04, US-VE-03
 * AC2), whether the price was set from the list of missing prices or on the price list. Weighings
 * with a price keep it, and free weighings stay free (US-VE-01 AC11).
 *
 * <p>Runs in the transaction that creates the price, so the price and the weighings that get it are
 * saved together or not at all. The administrator was checked when the price was created.
 */
@Component
class PriceCreatedListener {

    /** Later than any weighing, for a price without an end. PostgreSQL dates end in year 5874897. */
    private static final LocalDate NO_END = LocalDate.of(9999, 12, 31);

    private final WeighingRepository weighings;
    private final PriceLookupService prices;

    PriceCreatedListener(WeighingRepository weighings, PriceLookupService prices) {
        this.weighings = weighings;
        this.prices = prices;
    }

    /**
     * A new default price goes to every customer's weighings of the crop, except where the customer
     * has its own price on the weighing's day (US-PR-03). The lookup decides, so the rule "customer
     * price before default price" is only written once. On the days the new price covers, a default
     * price from the lookup is the new price.
     */
    @EventListener
    void giveTheDefaultPriceToWeighingsMissingOne(CropPriceCreated price) {
        weighings
                .findMissingPriceOfCropBetween(
                        price.admin().organisationId(), price.cropId(), price.firstDay(), orNoEnd(price.lastDay()))
                .forEach(weighing -> prices.priceFor(
                                price.admin(), weighing.getCropId(), weighing.getCustomerId(), weighing.getWeighedOn())
                        .filter(ValidPrice::isDefault)
                        .ifPresent(valid -> weighing.receivePrice(valid.pricePerKg())));
    }

    /** A new customer price goes only to that customer's weighings of the crop (US-PR-03). */
    @EventListener
    void giveTheCustomerPriceToWeighingsMissingOne(CustomerPriceCreated price) {
        weighings
                .findMissingPriceOfCropAndCustomerBetween(
                        price.admin().organisationId(),
                        price.cropId(),
                        price.customerId(),
                        price.firstDay(),
                        orNoEnd(price.lastDay()))
                .forEach(weighing -> weighing.receivePrice(price.pricePerKg()));
    }

    private static LocalDate orNoEnd(LocalDate lastDay) {
        return lastDay == null ? NO_END : lastDay;
    }
}
