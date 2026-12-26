package dk.harvestadmin.orders;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.common.RegistrationTime;
import dk.harvestadmin.containers.ContainerConversion;
import dk.harvestadmin.containers.ContainerService;
import dk.harvestadmin.harvestplans.PlannedCrop;
import dk.harvestadmin.harvestplans.PlannedCropService;
import dk.harvestadmin.weighing.LineWeighing;
import dk.harvestadmin.weighing.OrderLineWeighing;
import dk.harvestadmin.weighing.WeighingResponse;
import dk.harvestadmin.weighing.WeighingService;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Today's harvest (US-DH-01): the kitchens' order lines for a day, which the gardener marks
 * harvested in the field and weighs in the barn (US-VE-04). Only {@code GARDENER} reads and marks,
 * as only gardeners have the page (docs/design/navigation.md). Every method only sees the user's own
 * organisation (ADR-0005).
 *
 * <p>The mark is a status on the order line (D3) and stores no quantity. What is weighed is what is
 * invoiced, also when it differs from the order (AC4). Vejning weighs harvested lines here, so a
 * weighing is linked to the line it weighs (US-VE-04).
 */
@Service
class TodaysHarvestService {

    static final String NOT_HARVESTED = "Only a harvested line can be weighed";
    static final String LINE_WEIGHED = "The line is weighed in full";
    static final String LINE_CLOSED = "The line is closed. Reopen it to weigh more on it";
    static final String HAS_WEIGHINGS = "The line has weighings, so it stays harvested";
    static final String NOTHING_WEIGHED = "Only a line with weighings can be closed";

    private final OrderLineRepository lines;
    private final PlannedCropService plannedCrops;
    private final WeighingService weighings;
    private final ContainerService containers;
    private final Clock clock;

    TodaysHarvestService(
            OrderLineRepository lines,
            PlannedCropService plannedCrops,
            WeighingService weighings,
            ContainerService containers,
            Clock clock) {
        this.lines = lines;
        this.plannedCrops = plannedCrops;
        this.weighings = weighings;
        this.containers = containers;
        this.clock = clock;
    }

    /**
     * An order line as today's harvest shows it, with its crop on the harvest plan and the crop's
     * status there, e.g. {@code LAST_TIME} for "Sidste gang i sæsonen".
     */
    record HarvestLine(OrderLine line, PlannedCrop planned) {}

    /** The day's lines and the next day after it with lines, if any. */
    record HarvestDay(LocalDate day, List<HarvestLine> lines, Optional<LocalDate> nextDayWithLines) {}

    /** A harvested line as Vejning shows it: how much is weighed, and the weighings made on it. */
    record WeighLine(HarvestLine harvestLine, WeighingProgress progress, List<LineWeighing> weighings) {

        OrderLine line() {
            return harvestLine.line();
        }
    }

    /**
     * A weighing made on a line, and the line as it is after it. {@code repeated} when the weighing
     * was registered before with the same key and is answered again (US-OF-01).
     */
    record WeighedLine(WeighingResponse weighing, WeighLine line, boolean repeated) {}

    /** Every customer's order lines for the day, in the order they were entered (AC1). */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('GARDENER')")
    public HarvestDay onDay(AuthenticatedUser gardener, LocalDate day) {
        List<OrderLine> dayLines = lines.findOnDay(gardener.organisationId(), day);
        Map<UUID, PlannedCrop> planned = plannedCrops.byItemIds(
                gardener, dayLines.stream().map(OrderLine::getHarvestPlanItemId).collect(Collectors.toSet()));
        return new HarvestDay(
                day,
                dayLines.stream().map(line -> withPlan(line, planned)).toList(),
                lines.findNextDayWithLines(gardener.organisationId(), day));
    }

    /**
     * Marks the line harvested, or clears the mark (AC2, AC3). Only lines for today or yesterday can
     * be marked (409 otherwise). A line with weighings stays harvested (409, decided on US-VE-04). A
     * line in another organisation or a cancelled one is not found.
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public HarvestLine setHarvested(AuthenticatedUser gardener, UUID lineId, boolean harvested) {
        OrderLine line = markableLine(gardener, lineId);
        if (!harvested && !weighings.onOrderLines(gardener, List.of(lineId)).isEmpty()) {
            throw new ConflictException(HAS_WEIGHINGS);
        }
        line.setHarvested(harvested, gardener.id(), Instant.now(clock));
        return withPlan(line, plannedCrops.byItemIds(gardener, List.of(line.getHarvestPlanItemId())));
    }

    /**
     * The day's harvested lines that are not weighed in full, in the order they were entered, with
     * customer, crop and ordered quantity (US-VE-04 AC1) and how much is weighed (AC2).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('GARDENER')")
    public List<WeighLine> toWeigh(AuthenticatedUser gardener, LocalDate day) {
        List<OrderLine> harvested = lines.findOnDay(gardener.organisationId(), day).stream()
                .filter(OrderLine::isHarvested)
                .toList();
        return weighLines(gardener, harvested).stream()
                .filter(line -> line.progress().state() != WeighingProgress.State.WEIGHED)
                .toList();
    }

    /**
     * Weighs on a harvested line with the line's crop, customer and day (AC1). Only a harvested line
     * for today or yesterday that is not closed can be weighed (409 otherwise). The days are counted
     * from {@code registeredAt}, when the weighing was made on the device, or from now without it
     * (US-OF-02 AC11). A line weighed in full takes no more (409), so the same harvest is not counted
     * twice when two gardeners weigh it (US-OF-02 AC12).
     *
     * <p>A weighing already made on the line with the key is answered again before the line is
     * checked, so saving again after a lost answer finds it, also when the line has been closed
     * since (US-OF-01 AC2).
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public WeighedLine weigh(
            AuthenticatedUser gardener,
            UUID lineId,
            UUID idempotencyKey,
            UUID containerId,
            Integer containerCount,
            int grossGrams,
            Instant registeredAt) {
        OrderLine line = lockedLine(gardener, lineId);
        Optional<WeighingResponse> earlier = weighings.earlierOnOrderLine(gardener, lineId, idempotencyKey);
        if (earlier.isPresent()) {
            return new WeighedLine(earlier.get(), weighLines(gardener, List.of(line)).getFirst(), true);
        }
        RegistrationTime registered = RegistrationTime.of(registeredAt, clock);
        requireMarkable(line, registered.day());
        if (!line.isHarvested()) {
            throw new ConflictException(NOT_HARVESTED);
        }
        if (line.isClosed()) {
            throw new ConflictException(LINE_CLOSED);
        }
        if (weighLines(gardener, List.of(line)).getFirst().progress().state() == WeighingProgress.State.WEIGHED) {
            throw new ConflictException(LINE_WEIGHED);
        }
        PlannedCrop crop = plannedCrops.byItemIds(gardener, List.of(line.getHarvestPlanItemId()))
                .get(line.getHarvestPlanItemId());
        WeighingResponse weighing = weighings.registerForOrderLine(
                gardener,
                new OrderLineWeighing(
                        idempotencyKey,
                        line.getId(),
                        crop.cropId(),
                        line.getCustomerId(),
                        line.getDeliveryDate(),
                        containerId,
                        containerCount,
                        grossGrams,
                        registered));
        return new WeighedLine(weighing, weighLines(gardener, List.of(line)).getFirst(), false);
    }

    /**
     * Closes a partly weighed line, so it counts as weighed when less was harvested than ordered, or
     * reopens it. Only a line with weighings can be closed (409 otherwise), and only for today or
     * yesterday.
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public WeighLine setClosed(AuthenticatedUser gardener, UUID lineId, boolean closed) {
        OrderLine line = markableLine(gardener, lineId);
        if (closed && weighings.onOrderLines(gardener, List.of(lineId)).isEmpty()) {
            throw new ConflictException(NOTHING_WEIGHED);
        }
        line.setClosed(closed, gardener.id(), Instant.now(clock));
        return weighLines(gardener, List.of(line)).getFirst();
    }

    /** The line, locked, if it can be changed: it is for today or yesterday (409 otherwise). */
    private OrderLine markableLine(AuthenticatedUser gardener, UUID lineId) {
        OrderLine line = lockedLine(gardener, lineId);
        requireMarkable(line, LocalDate.now(clock));
        return line;
    }

    /**
     * The line, locked, so a weighing and undoing the harvested mark cannot pass each other. A line
     * in another organisation or cancelled is not found (404).
     */
    private OrderLine lockedLine(AuthenticatedUser gardener, UUID lineId) {
        return lines.lockInOrganisation(gardener.organisationId(), lineId)
                .orElseThrow(() -> new NotFoundException("Order line"));
    }

    /** Only lines for today or yesterday can be changed (409). */
    private static void requireMarkable(OrderLine line, LocalDate today) {
        if (!HarvestWindow.canMark(line.getDeliveryDate(), today)) {
            throw new ConflictException(HarvestWindow.DAY_NOT_ALLOWED);
        }
    }

    private List<WeighLine> weighLines(AuthenticatedUser gardener, List<OrderLine> harvested) {
        if (harvested.isEmpty()) {
            return List.of();
        }
        Map<UUID, PlannedCrop> planned = plannedCrops.byItemIds(
                gardener, harvested.stream().map(OrderLine::getHarvestPlanItemId).collect(Collectors.toSet()));
        Map<UUID, List<LineWeighing>> byLine = weighings
                .onOrderLines(gardener, harvested.stream().map(OrderLine::getId).toList())
                .stream()
                .collect(Collectors.groupingBy(LineWeighing::orderLineId));
        ContainerConversion conversion = containers.conversion(gardener);
        return harvested.stream()
                .map(line -> {
                    List<LineWeighing> made = byLine.getOrDefault(line.getId(), List.of());
                    WeighingProgress progress = WeighingProgress.of(
                            line.quantity(),
                            made.stream()
                                    .map(weighing -> new Quantity(weighing.containerCount(), weighing.containerId()))
                                    .toList(),
                            line.isClosed(),
                            conversion);
                    return new WeighLine(withPlan(line, planned), progress, made);
                })
                .toList();
    }

    /** A line's plan item is in the same organisation and never deleted from the database. */
    private static HarvestLine withPlan(OrderLine line, Map<UUID, PlannedCrop> planned) {
        PlannedCrop crop = planned.get(line.getHarvestPlanItemId());
        if (crop == null) {
            throw new IllegalStateException("Order line " + line.getId() + " has no harvest plan item");
        }
        return new HarvestLine(line, crop);
    }
}
