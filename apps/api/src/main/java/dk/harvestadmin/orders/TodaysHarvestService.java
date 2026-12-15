package dk.harvestadmin.orders;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.harvestplans.PlannedCrop;
import dk.harvestadmin.harvestplans.PlannedCropService;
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
 * invoiced, also when it differs from the order (AC4).
 */
@Service
class TodaysHarvestService {

    private final OrderLineRepository lines;
    private final PlannedCropService plannedCrops;
    private final Clock clock;

    TodaysHarvestService(OrderLineRepository lines, PlannedCropService plannedCrops, Clock clock) {
        this.lines = lines;
        this.plannedCrops = plannedCrops;
        this.clock = clock;
    }

    /**
     * An order line as today's harvest shows it, with its crop on the harvest plan and the crop's
     * status there, e.g. {@code LAST_TIME} for "Sidste gang i sæsonen".
     */
    record HarvestLine(OrderLine line, PlannedCrop planned) {}

    /** The day's lines and the next day after it with lines, if any. */
    record HarvestDay(LocalDate day, List<HarvestLine> lines, Optional<LocalDate> nextDayWithLines) {}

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
     * be marked (409 otherwise). A line in another organisation or a cancelled one is not found.
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public HarvestLine setHarvested(AuthenticatedUser gardener, UUID lineId, boolean harvested) {
        OrderLine line = lines.findInOrganisation(gardener.organisationId(), lineId)
                .orElseThrow(() -> new NotFoundException("Order line"));
        LocalDate today = LocalDate.now(clock);
        if (!HarvestWindow.canMark(line.getDeliveryDate(), today)) {
            throw new ConflictException(HarvestWindow.DAY_NOT_ALLOWED);
        }
        line.setHarvested(harvested, gardener.id(), Instant.now(clock));
        return withPlan(line, plannedCrops.byItemIds(gardener, List.of(line.getHarvestPlanItemId())));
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
