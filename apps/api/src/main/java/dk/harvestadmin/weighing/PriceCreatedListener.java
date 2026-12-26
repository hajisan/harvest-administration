package dk.harvestadmin.weighing;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.prices.CropPriceCreated;
import dk.harvestadmin.prices.CustomerPriceCreated;
import dk.harvestadmin.prices.PriceLookupService;
import dk.harvestadmin.prices.ValidPrice;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Gives a new price to the weighings that are missing a price on the days it covers (BR-04, US-VE-03
 * AC2), whether the price was set from the list of missing prices or on the price list. Weighings
 * with a price keep it, and free weighings stay free (US-VE-01 AC11). Each weighing that gets the
 * price has it written to its history with the administrator who created the price (US-VE-02).
 *
 * <p>Runs in the transaction that creates the price, so the price and the weighings that get it are
 * saved together or not at all. The administrator was checked when the price was created. The
 * weighings are locked while they are read, so a correction at the same time is not overwritten, and
 * one corrected to another crop or customer does not get the old one's price (#166).
 */
@Component
class PriceCreatedListener {

    /** Later than any weighing, for a price without an end. PostgreSQL dates end in year 5874897. */
    private static final LocalDate NO_END = LocalDate.of(9999, 12, 31);

    private final WeighingRepository weighings;
    private final PriceLookupService prices;
    private final WeighingRevisions revisions;

    PriceCreatedListener(WeighingRepository weighings, PriceLookupService prices, WeighingRevisions revisions) {
        this.weighings = weighings;
        this.prices = prices;
        this.revisions = revisions;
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
                .lockMissingPriceOfCropBetween(
                        price.admin().organisationId(), price.cropId(), price.firstDay(), orNoEnd(price.lastDay()))
                .forEach(weighing -> prices.priceFor(
                                price.admin(), weighing.getCropId(), weighing.getCustomerId(), weighing.getWeighedOn())
                        .filter(ValidPrice::isDefault)
                        .ifPresent(valid -> receive(weighing, valid.pricePerKg(), price.admin())));
    }

    /** A new customer price goes only to that customer's weighings of the crop (US-PR-03). */
    @EventListener
    void giveTheCustomerPriceToWeighingsMissingOne(CustomerPriceCreated price) {
        weighings
                .lockMissingPriceOfCropAndCustomerBetween(
                        price.admin().organisationId(),
                        price.cropId(),
                        price.customerId(),
                        price.firstDay(),
                        orNoEnd(price.lastDay()))
                .forEach(weighing -> receive(weighing, price.pricePerKg(), price.admin()));
    }

    /** The new price is a change to the weighing's amount, so it goes in its history with who set it. */
    private void receive(Weighing weighing, BigDecimal pricePerKg, AuthenticatedUser admin) {
        WeighingValues before = weighing.values();
        weighing.receivePrice(pricePerKg);
        revisions.updated(weighing, before, admin.id());
    }

    private static LocalDate orNoEnd(LocalDate lastDay) {
        return lastDay == null ? NO_END : lastDay;
    }
}
