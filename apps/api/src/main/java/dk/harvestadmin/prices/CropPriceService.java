package dk.harvestadmin.prices;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.crops.CropService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Default prices per kg with validity periods (US-PR-01). {@code GARDENER} and {@code ADMIN} read
 * the price list. {@code KITCHEN} does not, because a kitchen with its own price would see what the
 * other kitchen pays: it sees its own prices on the order page, through
 * {@link PriceLookupService#kitchenPrices} (US-PR-02, US-AU-04). Only {@code ADMIN} creates, changes
 * and deletes them. Every method only sees the user's own organisation (ADR-0005).
 *
 * <p>Public, because other features read default prices through it and never through the repository
 * (ADR-0009). A weighing's price also depends on customer prices, so weighing asks
 * {@link PriceLookupService#priceFor} instead (US-PR-03).
 */
@Service
public class CropPriceService {

    static final String OVERLAP = "The crop already has a price in this period";

    /** The exclusion constraint in V7__crop_price.sql. */
    private static final String NO_OVERLAP_CONSTRAINT = "crop_price_no_overlap";

    private final CropPriceRepository prices;
    private final CropService crops;
    private final ApplicationEventPublisher events;

    CropPriceService(CropPriceRepository prices, CropService crops, ApplicationEventPublisher events) {
        this.prices = prices;
        this.crops = crops;
        this.events = events;
    }

    /** Every default price in the organisation, the oldest first per crop. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public List<CropPrice> list(AuthenticatedUser user) {
        return prices.findAllInOrganisation(user.organisationId());
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public CropPrice get(AuthenticatedUser user, UUID id) {
        return find(user, id);
    }

    /**
     * The default price per kg valid for the crop on the day, or empty if the crop has none then.
     * A price changed later does not change the answer for an earlier day (AC4).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public Optional<BigDecimal> priceOn(AuthenticatedUser user, UUID cropId, LocalDate day) {
        return prices.findValidOn(user.organisationId(), cropId, day).map(CropPrice::getPricePerKg);
    }

    /**
     * Sets a price from Monday of the ISO week, valid until the next price starts. The price that
     * was valid on that Monday ends the day before (AC2). Weighings missing a price on the days the
     * new price covers get it in the same transaction, through {@link CropPriceCreated} (BR-04).
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public CropPrice create(AuthenticatedUser admin, UUID cropId, int isoYear, int week, BigDecimal pricePerKg) {
        return createFrom(admin, cropId, CropPrice.firstDayOfWeek(isoYear, week), pricePerKg);
    }

    /**
     * Starts a new price period from Monday of the ISO week with a price for each crop (US-PR-06).
     * Each price is created exactly as a single new price is, so the previous price of each crop
     * ends the day before and {@link CropPriceCreated} is published for each. All prices are saved
     * or none: a crop in another organisation (404) or a crop that already has a price from that
     * Monday (409) rolls back the whole period.
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public List<CropPrice> startPeriod(
            AuthenticatedUser admin, int isoYear, int week, List<NewPeriodPrice> newPrices) {
        LocalDate firstDay = CropPrice.firstDayOfWeek(isoYear, week);
        Set<UUID> cropIds = new HashSet<>();
        for (NewPeriodPrice price : newPrices) {
            if (!cropIds.add(price.cropId())) {
                throw new InvalidValueException("A crop can only have one price in a new period");
            }
        }
        return newPrices.stream()
                .map(price -> createFrom(admin, price.cropId(), firstDay, price.pricePerKg()))
                .toList();
    }

    /** The one place a new default price is created, for a single price and for a new period. */
    private CropPrice createFrom(AuthenticatedUser admin, UUID cropId, LocalDate firstDay, BigDecimal pricePerKg) {
        if (!crops.isInOrganisation(admin, cropId)) {
            throw new NotFoundException("Crop");
        }
        PriceChain<CropPrice> chain = new PriceChain<>(prices.findByCrop(admin.organisationId(), cropId));
        CropPrice created = new CropPrice(
                admin.organisationId(),
                cropId,
                firstDay,
                chain.lastDayOfNewPrice(firstDay).orElse(null),
                pricePerKg);
        // Flushed one at a time: Hibernate inserts before it updates, and the new price would
        // overlap the old one until the old one is ended.
        chain.endedBy(firstDay).ifPresent(previous -> {
            previous.endOn(firstDay.minusDays(1));
            saveAndFlush(previous);
        });
        CropPrice saved = saveAndFlush(created);
        events.publishEvent(new CropPriceCreated(
                admin,
                saved.getCropId(),
                saved.getValidFrom(),
                saved.getValidTo(),
                saved.getPricePerKg()));
        return saved;
    }

    /**
     * Saves the price history of a crop read from the spreadsheet (US-IM-01), oldest first, but only
     * if the crop has no prices yet: prices the farm has set in the app are never overwritten, and a
     * second import creates no duplicates (AC5). Returns whether the history was saved. Periods that
     * overlap are rejected by the database, as when prices are set by hand.
     *
     * <p>Publishes no {@link CropPriceCreated}: an imported weighing keeps the price typed on its
     * row, or none, so the totals still match the spreadsheet (US-IM-01 AC2).
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public boolean importHistory(AuthenticatedUser admin, UUID cropId, List<ImportedPrice> history) {
        if (!crops.isInOrganisation(admin, cropId)) {
            throw new NotFoundException("Crop");
        }
        if (!prices.findByCrop(admin.organisationId(), cropId).isEmpty()) {
            return false;
        }
        history.stream()
                .sorted(Comparator.comparing(ImportedPrice::validFrom))
                .forEach(price -> saveAndFlush(new CropPrice(
                        admin.organisationId(), cropId, price.validFrom(), price.validTo(), price.pricePerKg())));
        return true;
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public CropPrice changePrice(AuthenticatedUser admin, UUID id, BigDecimal pricePerKg) {
        CropPrice price = find(admin, id);
        price.changePrice(pricePerKg);
        return price;
    }

    /**
     * Deletes the price. The price before it takes over its period, so deleting undoes adding it
     * and leaves no days without a price.
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public void delete(AuthenticatedUser admin, UUID id) {
        CropPrice price = find(admin, id);
        Optional<CropPrice> previous =
                new PriceChain<>(prices.findByCrop(admin.organisationId(), price.getCropId())).before(price);
        // Deleted first: Hibernate updates before it deletes, and the longer period would overlap.
        prices.delete(price);
        prices.flush();
        previous.ifPresent(earlier -> {
            earlier.endOn(price.getValidTo());
            saveAndFlush(earlier);
        });
    }

    private CropPrice find(AuthenticatedUser user, UUID id) {
        return prices.findByIdAndOrganisationId(id, user.organisationId())
                .orElseThrow(() -> new NotFoundException("Price"));
    }

    /** Saves now, so an overlap is reported as a conflict here and not when the transaction ends. */
    private CropPrice saveAndFlush(CropPrice price) {
        try {
            return prices.saveAndFlush(price);
        } catch (DataIntegrityViolationException e) {
            if (String.valueOf(e.getMostSpecificCause().getMessage()).contains(NO_OVERLAP_CONSTRAINT)) {
                // A price already starts on the same day, or another administrator saved at the
                // same moment: the database decides (AC3).
                throw new ConflictException(OVERLAP);
            }
            throw e;
        }
    }
}
