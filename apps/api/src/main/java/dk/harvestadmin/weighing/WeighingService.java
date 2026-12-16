package dk.harvestadmin.weighing;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.containers.ContainerService;
import dk.harvestadmin.crops.CropService;
import dk.harvestadmin.customers.CustomerService;
import dk.harvestadmin.prices.PriceLookupService;
import dk.harvestadmin.prices.ValidPrice;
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
import java.util.UUID;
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
 * <p>Public, because the order page asks it what has been delivered so far (ADR-0009).
 */
@Service
public class WeighingService {

    static final String CROP_ARCHIVED = "The crop is archived";
    static final String DAY_NOT_ALLOWED = "A weighing is dated today or yesterday";
    static final String NO_VALID_PRICE = "The crop has no price on the weighing's day";

    private final WeighingRepository weighings;
    private final CropService crops;
    private final CustomerService customers;
    private final ContainerService containers;
    private final PriceLookupService prices;
    private final Clock clock;

    WeighingService(
            WeighingRepository weighings,
            CropService crops,
            CustomerService customers,
            ContainerService containers,
            PriceLookupService prices,
            Clock clock) {
        this.weighings = weighings;
        this.crops = crops;
        this.customers = customers;
        this.containers = containers;
        this.prices = prices;
        this.clock = clock;
    }

    /**
     * Registers a weighing with the tare of its containers and the price valid on its day, both
     * copied (AC1 to AC5). It needs no harvest plan or order: without them it is a direct
     * registration, e.g. surplus for the farm shop (AC6).
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public Weighing register(AuthenticatedUser gardener, NewWeighing request) {
        LocalDate day = allowedDay(request.weighedOn());
        if (crops.choice(gardener, request.cropId()).archived()) {
            throw new ConflictException(CROP_ARCHIVED);
        }
        customers.requireChoosable(gardener, request.customerId());
        Tare tare = tareOf(gardener, request.containerId(), request.containerCount());
        return save(gardener, null, request.cropId(), request.customerId(), day, tare, request.grossGrams());
    }

    /**
     * Registers a weighing against a kitchen's order line, with the line's crop, customer and day
     * (US-VE-04 AC1). Today's harvest checks the line first: that it is in the organisation,
     * harvested and not closed. The crop and the customer are not checked for being archived,
     * because the kitchen ordered them before, and what was harvested must be weighed.
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public WeighingResponse registerForOrderLine(AuthenticatedUser gardener, OrderLineWeighing request) {
        LocalDate day = allowedDay(Objects.requireNonNull(request.weighedOn()));
        Tare tare = tareOf(gardener, request.containerId(), request.containerCount());
        return WeighingResponse.from(save(
                gardener,
                Objects.requireNonNull(request.orderLineId()),
                request.cropId(),
                request.customerId(),
                day,
                tare,
                request.grossGrams()));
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
            UUID orderLineId,
            UUID cropId,
            UUID customerId,
            LocalDate day,
            Tare tare,
            int grossGrams) {
        return weighings.save(new Weighing(
                gardener.organisationId(),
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
                Instant.now(clock)));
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
        return weighings.totalsPerCustomerBetween(admin.organisationId(), from, to).stream()
                .map(WeighingService::periodTotal)
                .toList();
    }

    /**
     * The organisation's weighings from one day to another added up per crop and customer
     * (US-OV-02), by the same rules as {@link #totalsBetween}.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public List<CropPeriodTotal> cropTotalsBetween(AuthenticatedUser admin, LocalDate from, LocalDate to) {
        return weighings.totalsPerCropAndCustomerBetween(admin.organisationId(), from, to).stream()
                .map(row -> new CropPeriodTotal(row.getCropId(), periodTotal(row)))
                .toList();
    }

    private static PeriodTotal periodTotal(WeighingRepository.PeriodTotalRow row) {
        return new PeriodTotal(
                row.getCustomerId(),
                Math.toIntExact(row.getWeighings()),
                row.getNetGrams(),
                row.getAmount().setScale(2),
                Math.toIntExact(row.getMissingPriceWeighings()),
                row.getMissingPriceGrams());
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
        Weighing weighing = find(admin, weighingId);
        weighing.markFree(free);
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
        Weighing weighing = find(admin, weighingId);
        BigDecimal price = prices.priceFor(
                        admin, weighing.getCropId(), weighing.getCustomerId(), weighing.getWeighedOn())
                .map(ValidPrice::pricePerKg)
                .orElseThrow(() -> new ConflictException(NO_VALID_PRICE));
        weighing.receivePrice(price);
        return weighing;
    }

    private Weighing find(AuthenticatedUser user, UUID weighingId) {
        return weighings.findByIdAndOrganisationId(weighingId, user.organisationId())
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
     * The day on the device, which is today or yesterday in Danish time, so a weighing queued
     * offline before midnight keeps its day (as decided in #111). Without one, today.
     */
    private LocalDate allowedDay(LocalDate weighedOn) {
        LocalDate today = LocalDate.now(clock);
        if (weighedOn == null) {
            return today;
        }
        if (!weighedOn.equals(today) && !weighedOn.equals(today.minusDays(1))) {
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
        if (containerCount == null) {
            throw new InvalidValueException("A container needs a number of containers");
        }
        int gramsEach = containers.tareGrams(gardener, containerId);
        return new Tare(containerId, containerCount, gramsEach);
    }
}
