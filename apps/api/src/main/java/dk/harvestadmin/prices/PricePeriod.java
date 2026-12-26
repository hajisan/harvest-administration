package dk.harvestadmin.prices;

import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.IsoWeeks;
import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.MappedSuperclass;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * A price per kg for a crop in a period: the default price for every customer ({@link CropPrice})
 * or one customer's own price ({@link CustomerPrice}). Both days of the period are included, and a
 * price without a last day is valid until a new one starts. The database keeps the periods of one
 * chain from overlapping.
 *
 * <p>Crop and first day never change. A new period is a new price, so the chain of periods stays
 * easy to follow.
 */
@MappedSuperclass
public abstract class PricePeriod extends OrganisationOwnedEntity {

    /** {@code numeric(10, 2)}: up to 99,999,999.99 kr. per kg. */
    static final int MAX_INTEGER_DIGITS = 8;

    static final int MAX_DECIMALS = 2;

    @Column(name = "crop_id", nullable = false, updatable = false)
    private UUID cropId;

    @Column(name = "valid_from", nullable = false, updatable = false)
    private LocalDate validFrom;

    @Column(name = "valid_to")
    private LocalDate validTo;

    @Column(name = "price_per_kg", nullable = false)
    private BigDecimal pricePerKg;

    protected PricePeriod() {
        // For JPA.
    }

    PricePeriod(UUID organisationId, UUID cropId, LocalDate validFrom, LocalDate validTo, BigDecimal pricePerKg) {
        super(organisationId);
        this.cropId = cropId;
        this.validFrom = validFrom;
        endOn(validTo);
        changePrice(pricePerKg);
    }

    /**
     * Monday of an ISO week that exists in the year. Unlike a season, a price starts on a real
     * day, so week 53 in a year with only 52 weeks is rejected instead of read as the last week.
     */
    static LocalDate firstDayOfWeek(int isoYear, int week) {
        IsoWeeks.validWeek(week);
        if (week > IsoWeeks.weeksIn(isoYear)) {
            throw new InvalidValueException(isoYear + " has no week " + week);
        }
        return IsoWeeks.monday(isoYear, week);
    }

    /** Sunday of an ISO week that exists in the year, the last day of a price that ends in that week. */
    static LocalDate lastDayOfWeek(int isoYear, int week) {
        return firstDayOfWeek(isoYear, week).plusDays(6);
    }

    /** Whether the price is valid on the day. */
    public boolean covers(LocalDate day) {
        return !day.isBefore(validFrom) && (validTo == null || !day.isAfter(validTo));
    }

    /** Sets the last day the price is valid. {@code null} means until a new price starts. */
    void endOn(LocalDate lastDay) {
        if (lastDay != null && lastDay.isBefore(validFrom)) {
            throw new InvalidValueException("A price cannot end before it starts");
        }
        validTo = lastDay;
    }

    /** Corrects the price, e.g. a typing error. The period stays the same. */
    void changePrice(BigDecimal newPricePerKg) {
        pricePerKg = validPrice(newPricePerKg);
    }

    /** The price as it is stored, or an exception if it is not above 0 with at most two decimals. */
    static BigDecimal validPrice(BigDecimal price) {
        if (price == null || price.signum() <= 0) {
            throw new InvalidValueException("A price per kg must be above 0");
        }
        BigDecimal stripped = price.stripTrailingZeros();
        if (stripped.scale() > MAX_DECIMALS || stripped.precision() - stripped.scale() > MAX_INTEGER_DIGITS) {
            throw new InvalidValueException("A price per kg has at most " + MAX_INTEGER_DIGITS
                    + " digits before and " + MAX_DECIMALS + " after the decimal point");
        }
        return price.setScale(MAX_DECIMALS);
    }

    public UUID getCropId() {
        return cropId;
    }

    public LocalDate getValidFrom() {
        return validFrom;
    }

    /** The last day the price is valid, or {@code null} if it is valid until a new price starts. */
    public LocalDate getValidTo() {
        return validTo;
    }

    public BigDecimal getPricePerKg() {
        return pricePerKg;
    }
}
