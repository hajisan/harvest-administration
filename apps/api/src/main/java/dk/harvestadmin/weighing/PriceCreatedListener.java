package dk.harvestadmin.weighing;

import dk.harvestadmin.prices.CropPriceCreated;
import java.time.LocalDate;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Gives a new default price to the crop's weighings that are missing a price on the days it covers
 * (BR-04, US-VE-03 AC2), whether the price was set from the list of missing prices or on the price
 * list. Weighings with a price keep it, and free weighings stay free (US-VE-01 AC11).
 *
 * <p>Runs in the transaction that creates the price, so the price and the weighings that get it are
 * saved together or not at all. The administrator was checked when the price was created.
 */
@Component
class PriceCreatedListener {

    /** Later than any weighing, for a price without an end. PostgreSQL dates end in year 5874897. */
    private static final LocalDate NO_END = LocalDate.of(9999, 12, 31);

    private final WeighingRepository weighings;

    PriceCreatedListener(WeighingRepository weighings) {
        this.weighings = weighings;
    }

    @EventListener
    void giveThePriceToWeighingsMissingOne(CropPriceCreated price) {
        LocalDate lastDay = price.lastDay() == null ? NO_END : price.lastDay();
        weighings
                .findMissingPriceOfCropBetween(price.organisationId(), price.cropId(), price.firstDay(), lastDay)
                .forEach(weighing -> weighing.receivePrice(price.pricePerKg()));
    }
}
