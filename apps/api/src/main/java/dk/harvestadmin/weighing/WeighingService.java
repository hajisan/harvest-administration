package dk.harvestadmin.weighing;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.common.RegistrationTime;
import dk.harvestadmin.containers.ContainerService;
import dk.harvestadmin.crops.CropService;
import dk.harvestadmin.customers.CustomerService;
import dk.harvestadmin.prices.PriceLookupService;
import dk.harvestadmin.prices.ValidPrice;
import dk.harvestadmin.users.UserNameService;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Weighings registered at the scale (US-VE-01). Only {@code GARDENER} registers and lists them, as
 * only gardeners have the Vejning page (docs/design/navigation.md). Only {@code ADMIN} resolves
 * weighings missing a price (US-VE-03). Kitchens read orders and prices,
 * never weighings, only what has been delivered to them in kr. (US-BE-01 AC9). Every method only sees
 * the user's own organisation (ADR-0005).
 *
 * <p>A weighing is corrected, deleted and restored by {@code GARDENER} on the days it can be
 * registered, today and yesterday, and by {@code ADMIN} on any day. Both read its history (US-VE-02).
 * Every change is written to the history in the same transaction (BR-10). Changes to the same
 * weighing are made one after the other (#166).
 *
 * <p>Public, because the order page asks it what has been delivered so far (ADR-0009).
 */
@Service
public class WeighingService {

    static final String CROP_ARCHIVED = "The crop is archived";
    static final String DAY_NOT_ALLOWED = "A weighing is dated today or yesterday";
    static final String NO_VALID_PRICE = "The crop has no price on the weighing's day";
    static final String DAY_NOT_CHANGEABLE = "A gardener changes weighings dated today or yesterday";
    static final String KEY_USED_ELSEWHERE = "The key belongs to a weighing on another order line, or without one";

    private final WeighingRepository weighings;
    private final CropService crops;
    private final CustomerService customers;
    private final ContainerService containers;
    private final PriceLookupService prices;
    private final WeighingRevisions revisions;
    private final UserNameService userNames;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    WeighingService(
            WeighingRepository weighings,
            CropService crops,
            CustomerService customers,
            ContainerService containers,
            PriceLookupService prices,
            WeighingRevisions revisions,
            UserNameService userNames,
            ApplicationEventPublisher events,
            Clock clock) {
        this.weighings = weighings;
        this.crops = crops;
        this.customers = customers;
        this.containers = containers;
        this.prices = prices;
        this.revisions = revisions;
        this.userNames = userNames;
        this.events = events;
        this.clock = clock;
    }

    /**
     * Registers a weighing with the tare of its containers and the price valid on its day, both
     * copied (AC1 to AC5). It needs no harvest plan or order: without them it is a direct
     * registration, e.g. surplus for the farm shop (AC6).
     *
     * <p>A weighing already registered with the request's key is answered again, before anything is
     * checked, so saving again after a lost answer never saves it twice (US-OF-01 AC2).
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public RegisteredWeighing register(AuthenticatedUser gardener, NewWeighing request) {
        Optional<WeighingResponse> earlier = earlierWithKey(gardener, request.idempotencyKey(), null);
        if (earlier.isPresent()) {
            return new RegisteredWeighing(earlier.get(), true);
        }
        RegistrationTime registered = RegistrationTime.of(request.registeredAt(), clock);
        LocalDate day = allowedDay(request.weighedOn(), registered);
        if (crops.choice(gardener, request.cropId()).archived()) {
            throw new ConflictException(CROP_ARCHIVED);
        }
        customers.requireChoosable(gardener, request.customerId());
        Tare tare = tareOf(gardener, request.containerId(), request.containerCount());
        Weighing saved = save(
                gardener,
                request.idempotencyKey(),
                null,
                request.cropId(),
                request.customerId(),
                day,
                tare,
                request.grossGrams(),
                registered.at());
        return new RegisteredWeighing(WeighingResponse.from(saved), false);
    }

    /**
     * The weighing already registered on the order line with the key, if any (US-OF-01 AC2). Today's
     * harvest asks before it checks the line, so saving again finds the weighing also when the line
     * has been closed since. The key is locked until the transaction ends, so a second request with
     * the same key waits for the first and then finds its weighing. A key used for a weighing on
     * another line, or without one, is a conflict (409).
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public Optional<WeighingResponse> earlierOnOrderLine(AuthenticatedUser gardener, UUID orderLineId, UUID key) {
        return earlierWithKey(gardener, key, Objects.requireNonNull(orderLineId));
    }

    private Optional<WeighingResponse> earlierWithKey(AuthenticatedUser gardener, UUID key, UUID orderLineId) {
        weighings.lockIdempotencyKey(gardener.organisationId() + ":" + Objects.requireNonNull(key));
        return weighings
                .findByOrganisationIdAndIdempotencyKey(gardener.organisationId(), key)
                .map(found -> {
                    if (!Objects.equals(found.getOrderLineId(), orderLineId)) {
                        throw new ConflictException(KEY_USED_ELSEWHERE);
                    }
                    return WeighingResponse.from(found);
                });
    }

    /**
     * Registers a weighing against a kitchen's order line, with the line's crop, customer and day
     * (US-VE-04 AC1). Today's harvest checks the line first: that it is in the organisation,
     * harvested and not closed. The crop and the customer are not checked for being archived,
     * because the kitchen ordered them before, and what was harvested must be weighed. It asks
     * {@link #earlierOnOrderLine} for a weighing with the key first, in the same transaction.
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public WeighingResponse registerForOrderLine(AuthenticatedUser gardener, OrderLineWeighing request) {
        LocalDate day = allowedDay(Objects.requireNonNull(request.weighedOn()), request.registered());
        Tare tare = tareOf(gardener, request.containerId(), request.containerCount());
        return WeighingResponse.from(save(
                gardener,
                Objects.requireNonNull(request.idempotencyKey()),
                Objects.requireNonNull(request.orderLineId()),
                request.cropId(),
                request.customerId(),
                day,
                tare,
                request.grossGrams(),
                request.registered().at()));
    }

    /** The weighings made against the order lines, the oldest first (US-VE-04). */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('GARDENER')")
    public List<LineWeighing> onOrderLines(AuthenticatedUser gardener, Collection<UUID> orderLineIds) {
        if (orderLineIds.isEmpty()) {
            return List.of();
        }
        return weighings.findOnOrderLines(gardener.organisationId(), orderLineIds).stream()
                .map(LineWeighing::from)
                .toList();
    }

    private Weighing save(
            AuthenticatedUser gardener,
            UUID idempotencyKey,
            UUID orderLineId,
            UUID cropId,
            UUID customerId,
            LocalDate day,
            Tare tare,
            int grossGrams,
            Instant registeredAt) {
        return weighings.save(new Weighing(
                gardener.organisationId(),
                idempotencyKey,
                orderLineId,
                cropId,
                customerId,
                day,
                tare,
                grossGrams,
                prices.priceFor(gardener, cropId, customerId, day)
                        .map(ValidPrice::pricePerKg)
                        .orElse(null),
                gardener.id(),
                Instant.now(clock),
                registeredAt));
    }

    /** The organisation's weighings on the day, the newest first. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('GARDENER')")
    public List<Weighing> onDay(AuthenticatedUser gardener, LocalDate day) {
        return weighings.findOnDay(gardener.organisationId(), day);
    }

    /**
     * What the customer's weighings from {@code from} to {@code to}, both included, come to in kr.
     * excluding VAT, with the price copied onto each weighing. A weighing without a price counts
     * 0 kr. ("Mangler pris"). The order page shows it as "Leveret indtil nu" for the kitchen's own
     * customer (US-BE-01 AC9), never single weighings.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('KITCHEN', 'ADMIN')")
    public BigDecimal deliveredAmount(AuthenticatedUser user, UUID customerId, LocalDate from, LocalDate to) {
        return weighings.findForCustomerBetween(user.organisationId(), customerId, from, to).stream()
                .map(Weighing::amount)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
    }

    /**
     * The weighings from {@code from} to {@code to}, both included, per customer, for the overview
     * (US-OV-01). Each weighing counts on its own date, so a week across a month end is split
     * between the months (BR-07). Only customers with weighings in the period are in the list.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public List<PeriodTotal> totalsBetween(AuthenticatedUser admin, LocalDate from, LocalDate to) {
        return DayCropTotal.perCustomer(dayTotals(admin, from, to));
    }

    /**
     * The organisation's weighings from one day to another added up per crop and customer
     * (US-OV-02), by the same rules as {@link #totalsBetween}.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public List<CropPeriodTotal> cropTotalsBetween(AuthenticatedUser admin, LocalDate from, LocalDate to) {
        return DayCropTotal.perCropAndCustomer(dayTotals(admin, from, to));
    }

    /**
     * The organisation's weighings from one day to another added up per day, crop and customer, for
     * the harvest record (US-OV-05), by the same rules as {@link #totalsBetween}, so its totals are
     * those of the overview.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public List<DayCropTotal> dayTotalsBetween(AuthenticatedUser admin, LocalDate from, LocalDate to) {
        return dayTotals(admin, from, to);
    }

    private List<DayCropTotal> dayTotals(AuthenticatedUser admin, LocalDate from, LocalDate to) {
        return weighings.totalsPerDayCropAndCustomerBetween(admin.organisationId(), from, to).stream()
                .map(row -> new DayCropTotal(
                        row.getDay(),
                        row.getCropId(),
                        new PeriodTotal(
                                row.getCustomerId(),
                                Math.toIntExact(row.getWeighings()),
                                row.getNetGrams(),
                                row.getAmount().setScale(2),
                                Math.toIntExact(row.getMissingPriceWeighings()),
                                row.getMissingPriceGrams())))
                .toList();
    }

    /**
     * One customer's weighings from {@code from} to {@code to}, both included, added up per crop
     * and price for the monthly statement (US-MO-01). A crop weighed at two prices is two lines
     * (AC3), and the weighings marked free and those missing a price are lines of their own. Each
     * weighing counts on its own date (BR-07), and deleted weighings do not count.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public List<StatementLineTotal> statementLinesBetween(
            AuthenticatedUser admin, UUID customerId, LocalDate from, LocalDate to) {
        return weighings.statementLinesBetween(admin.organisationId(), customerId, from, to).stream()
                .map(row -> new StatementLineTotal(
                        row.getCropId(),
                        PriceStatus.valueOf(row.getPriceStatus()),
                        row.getPricePerKg(),
                        Math.toIntExact(row.getWeighings()),
                        row.getNetGrams(),
                        row.getAmount().setScale(2)))
                .toList();
    }

    /**
     * The days from {@code from} to {@code to}, both included, with at least one weighing for the
     * customer that is not deleted: the customer's deliveries (D6, US-PR-07 AC3 and AC7).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public List<LocalDate> deliveryDaysBetween(AuthenticatedUser admin, UUID customerId, LocalDate from, LocalDate to) {
        return weighings.daysWithWeighingsBetween(admin.organisationId(), customerId, from, to);
    }


    /**
     * The organisation's weighings missing a price, grouped by crop, both from the scale and from
     * the spreadsheet (US-VE-03 AC1). Only the administrator resolves them, so only the
     * administrator lists them (AC5).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public List<MissingPriceCrop> missingPrices(AuthenticatedUser admin) {
        return MissingPriceCrop.groupByCrop(weighings.findMissingPrice(admin.organisationId()));
    }

    /**
     * Marks a weighing missing a price free on purpose, e.g. a sample, so it counts as 0 kr. and
     * leaves the list, or undoes it with {@code false} (US-VE-03 AC3). A weighing with a price is a
     * conflict.
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Weighing setFree(AuthenticatedUser admin, UUID weighingId, boolean free) {
        Weighing weighing = lock(admin, weighingId);
        WeighingValues before = weighing.values();
        weighing.markFree(free);
        revisions.updated(weighing, before, admin.id());
        return weighing;
    }

    /**
     * Gives a weighing missing a price the price valid for its customer on its day: the customer's own
     * price if it has one, else the default price (US-PR-03). That happens when the
     * price was already there, e.g. an imported weighing in a week where the spreadsheet row had
     * no price, but another row of the crop had. A weighing with a price, a free weighing, or a day
     * without a price is a conflict.
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Weighing useValidPrice(AuthenticatedUser admin, UUID weighingId) {
        Weighing weighing = lock(admin, weighingId);
        BigDecimal price = prices.priceFor(
                        admin, weighing.getCropId(), weighing.getCustomerId(), weighing.getWeighedOn())
                .map(ValidPrice::pricePerKg)
                .orElseThrow(() -> new ConflictException(NO_VALID_PRICE));
        WeighingValues before = weighing.values();
        weighing.receivePrice(price);
        revisions.updated(weighing, before, admin.id());
        return weighing;
    }

    /**
     * Corrects the crop, customer, container, number of containers or gross weight of a weighing
     * (US-VE-02 AC1), keeping the values before with who and when in its history. Keeping the
     * container keeps the tare the weighing was weighed with (US-VE-01 AC10), and a new container
     * gets its tare now. A new crop or customer must be one that can be chosen, and gets the price
     * valid on the weighing's day (BR-04).
     */
    @Transactional
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public Weighing correct(AuthenticatedUser user, UUID weighingId, WeighingCorrection correction) {
        Weighing weighing = lock(user, weighingId);
        requireMayChange(user, weighing);
        if (!weighing.getCropId().equals(correction.cropId())
                && crops.choice(user, correction.cropId()).archived()) {
            throw new ConflictException(CROP_ARCHIVED);
        }
        if (!weighing.getCustomerId().equals(correction.customerId())) {
            customers.requireChoosable(user, correction.customerId());
        }
        Tare tare = Objects.equals(weighing.getContainerId(), correction.containerId())
                        && correction.containerId() != null
                ? new Tare(correction.containerId(), countOf(correction.containerCount()), weighing.getTareGramsEach())
                : tareOf(user, correction.containerId(), correction.containerCount());
        WeighingValues before = weighing.values();
        weighing.correct(
                correction.cropId(),
                correction.customerId(),
                tare,
                correction.grossGrams(),
                (cropId, customerId, day) -> prices.priceFor(user, cropId, customerId, day)
                        .map(ValidPrice::pricePerKg)
                        .orElse(null));
        revisions.updated(weighing, before, user.id());
        return weighing;
    }

    /**
     * Deletes a weighing, so it no longer counts anywhere, but keeps it with who and when (US-VE-02
     * AC2). A weighing on an order line no longer counts on the line, and a closed line left without
     * weighings is reopened by today's harvest.
     */
    @Transactional
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public void delete(AuthenticatedUser user, UUID weighingId) {
        Weighing weighing = lock(user, weighingId);
        requireMayChange(user, weighing);
        weighing.markDeleted(user.id(), Instant.now(clock));
        revisions.deleted(weighing);
        if (weighing.getOrderLineId() != null) {
            events.publishEvent(new WeighingDeletedFromOrderLine(
                    user.organisationId(),
                    weighing.getOrderLineId(),
                    weighings.existsOnOrderLine(user.organisationId(), weighing.getOrderLineId())));
        }
    }

    /**
     * Restores a deleted weighing, so it counts again (US-VE-02 AC4). A weighing on an order line is
     * only restored while the line is still harvested (409 otherwise).
     */
    @Transactional
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public Weighing restore(AuthenticatedUser user, UUID weighingId) {
        Weighing weighing = lock(user, weighingId);
        requireMayChange(user, weighing);
        if (weighing.getOrderLineId() != null && weighing.isDeleted()) {
            events.publishEvent(new WeighingRestoringOnOrderLine(user.organisationId(), weighing.getOrderLineId()));
        }
        weighing.restore();
        revisions.restored(weighing, user.id());
        return weighing;
    }

    /**
     * The weighing's registration and every change after it, in order, with the name of who made
     * each (US-VE-02 AC3). Also for a deleted weighing.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public WeighingHistory history(AuthenticatedUser user, UUID weighingId) {
        Weighing weighing = find(user, weighingId);
        List<WeighingChange> changes = revisions.historyOf(weighing);
        Map<UUID, String> names = userNames.namesOf(
                user, changes.stream().map(WeighingChange::by).collect(Collectors.toSet()));
        return new WeighingHistory(weighing, changes, names);
    }

    /**
     * A gardener changes weighings on the days a weighing can be registered, today and yesterday; an
     * administrator on any day (US-VE-02). Kitchens are stopped by the role check before this.
     */
    private void requireMayChange(AuthenticatedUser user, Weighing weighing) {
        if (user.roles().contains(Role.ADMIN)) {
            return;
        }
        LocalDate today = LocalDate.now(clock);
        LocalDate day = weighing.getWeighedOn();
        if (!day.equals(today) && !day.equals(today.minusDays(1))) {
            throw new AccessDeniedException(DAY_NOT_CHANGEABLE);
        }
    }

    private Weighing find(AuthenticatedUser user, UUID weighingId) {
        return weighings.findByIdAndOrganisationId(weighingId, user.organisationId())
                .orElseThrow(() -> new NotFoundException("Weighing"));
    }

    /** The weighing, locked, for a method that changes it. Always the first thing the method reads. */
    private Weighing lock(AuthenticatedUser user, UUID weighingId) {
        return weighings.lockInOrganisation(user.organisationId(), weighingId)
                .orElseThrow(() -> new NotFoundException("Weighing"));
    }

    /**
     * Imports one day cell of the farm's spreadsheet as a weighing (US-IM-01). Only the import calls
     * it, as an administrator, so the rule that a weighing is dated today or yesterday does not apply:
     * the sheet holds the whole year. A cell that was imported before is not created again (AC5), and
     * one whose weight or price has changed since is reported, not changed.
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public SpreadsheetWeighingResult importFromSpreadsheet(AuthenticatedUser admin, SpreadsheetWeighing cell) {
        if (!crops.isInOrganisation(admin, cell.cropId())) {
            throw new NotFoundException("Crop");
        }
        if (!customers.isInOrganisation(admin, cell.customerId())) {
            throw new NotFoundException("Customer");
        }
        return weighings
                .findSpreadsheetCell(admin.organisationId(), cell.customerId(), cell.cropId(), cell.weighedOn())
                .map(stored -> alreadyImported(stored, cell))
                .orElseGet(() -> {
                    weighings.save(
                            Weighing.fromSpreadsheet(admin.organisationId(), cell, admin.id(), Instant.now(clock)));
                    return new SpreadsheetWeighingResult(SpreadsheetWeighingResult.Outcome.CREATED, cell.netGrams(),
                            cell.pricePerKg());
                });
    }

    /**
     * The weighings imported from the spreadsheet from {@code from} to {@code to}, both included, per
     * customer, so the import can compare them with the sheet's control figures (US-IM-01 AC2).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public List<CustomerTotal> spreadsheetTotals(AuthenticatedUser admin, LocalDate from, LocalDate to) {
        Map<UUID, List<Weighing>> byCustomer = new LinkedHashMap<>();
        for (Weighing weighing : weighings.findFromSpreadsheetBetween(admin.organisationId(), from, to)) {
            byCustomer.computeIfAbsent(weighing.getCustomerId(), id -> new ArrayList<>()).add(weighing);
        }
        return byCustomer.entrySet().stream()
                .map(entry -> totalOf(entry.getKey(), entry.getValue()))
                .toList();
    }

    private static SpreadsheetWeighingResult alreadyImported(Weighing stored, SpreadsheetWeighing cell) {
        if (stored.isDeleted()) {
            return new SpreadsheetWeighingResult(
                    SpreadsheetWeighingResult.Outcome.DELETED_SINCE_IMPORT,
                    stored.getNetGrams(),
                    stored.getPricePerKg());
        }
        boolean same = stored.getNetGrams() == cell.netGrams()
                && samePrice(stored.getPricePerKg(), cell.pricePerKg());
        return new SpreadsheetWeighingResult(
                same
                        ? SpreadsheetWeighingResult.Outcome.ALREADY_IMPORTED
                        : SpreadsheetWeighingResult.Outcome.CHANGED_SINCE_IMPORT,
                stored.getNetGrams(),
                stored.getPricePerKg());
    }

    /** 45 and 45.00 are the same price. */
    private static boolean samePrice(BigDecimal stored, BigDecimal read) {
        if (stored == null || read == null) {
            return Objects.equals(stored, read);
        }
        return stored.compareTo(read) == 0;
    }

    /** Every weighing is rounded to øre before the amounts are added up (BR-06). */
    private static CustomerTotal totalOf(UUID customerId, List<Weighing> ofCustomer) {
        return new CustomerTotal(
                customerId,
                ofCustomer.size(),
                ofCustomer.stream().mapToLong(Weighing::getNetGrams).sum(),
                ofCustomer.stream().map(Weighing::amount).reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add));
    }

    /**
     * The day on the device, which was today or yesterday in Danish time when the weighing was made
     * there, so one that waited for a connection keeps its day (US-OF-02 AC11). Without one, the day
     * it was made.
     */
    private static LocalDate allowedDay(LocalDate weighedOn, RegistrationTime registered) {
        if (weighedOn == null) {
            return registered.day();
        }
        if (!registered.allows(weighedOn)) {
            throw new InvalidValueException(DAY_NOT_ALLOWED);
        }
        return weighedOn;
    }

    private Tare tareOf(AuthenticatedUser gardener, UUID containerId, Integer containerCount) {
        if (containerId == null) {
            if (containerCount != null && containerCount != 0) {
                throw new InvalidValueException(Tare.COUNT_WITHOUT_CONTAINER);
            }
            return Tare.none();
        }
        int count = countOf(containerCount);
        return new Tare(containerId, count, containers.tareGrams(gardener, containerId));
    }

    private static int countOf(Integer containerCount) {
        if (containerCount == null) {
            throw new InvalidValueException("A container needs a number of containers");
        }
        return containerCount;
    }
}
