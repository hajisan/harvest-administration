package dk.harvestadmin.harvestplans;

import java.time.LocalDate;
import java.util.UUID;

/**
 * One crop on a week's harvest plan as the kitchens order it (US-BE-01): its status, the quantity
 * as number × container, and the note to the kitchens. Other features get this instead of the
 * entity (ADR-0009).
 *
 * @param containerCount the planned number of containers, or {@code null} when the item has no quantity
 * @param containerId the planned container, or {@code null} when the item has no quantity
 * @param note the note to the kitchens, or {@code null}
 * @param monday the Monday of the plan's week
 * @param closed whether the plan's week is over
 */
public record PlannedCrop(
        UUID itemId,
        UUID cropId,
        HarvestPlanItemStatus status,
        Integer containerCount,
        UUID containerId,
        String note,
        LocalDate monday,
        boolean closed) {

    /** Whether the plan says how much can be harvested. A paused crop may have no quantity. */
    public boolean hasQuantity() {
        return containerCount != null && containerId != null;
    }

    static PlannedCrop of(HarvestPlanItem item, PlanWeek week, boolean closed) {
        return new PlannedCrop(
                item.getId(),
                item.getCropId(),
                item.getStatus(),
                item.getContainerCount(),
                item.getContainerId(),
                item.getNote(),
                week.monday(),
                closed);
    }
}
