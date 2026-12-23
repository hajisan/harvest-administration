package dk.harvestadmin.harvestplans;

import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import dk.harvestadmin.common.InvalidValueException;
import java.time.Instant;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * One crop on a week's harvest plan: its status, the quantity as number × container (D5 in
 * docs/design/data-model.md) and a note to the kitchens. The quantity is optional, e.g. for a paused
 * crop. Like the plan, an item is marked deleted with who and when, and never removed (BR-10).
 */
@Entity
@Table(name = "harvest_plan_item")
class HarvestPlanItem extends OrganisationOwnedEntity {

    static final String CONTAINER_NOT_FOR_CROP = "The container is not one of the crop's containers";

    @Column(name = "harvest_plan_id", nullable = false, updatable = false)
    private UUID harvestPlanId;

    @Column(name = "crop_id", nullable = false, updatable = false)
    private UUID cropId;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false)
    private HarvestPlanItemStatus status;

    @Column(name = "container_count")
    private Integer containerCount;

    @Column(name = "container_id")
    private UUID containerId;

    @Column(name = "note")
    private String note;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "deleted_by")
    private UUID deletedBy;

    protected HarvestPlanItem() {
        // For JPA.
    }

    private HarvestPlanItem(
            UUID organisationId,
            UUID harvestPlanId,
            UUID cropId,
            HarvestPlanItemStatus status,
            Integer containerCount,
            UUID containerId) {
        super(organisationId);
        this.harvestPlanId = harvestPlanId;
        this.cropId = cropId;
        this.status = status;
        this.containerCount = containerCount;
        this.containerId = containerId;
    }

    /**
     * A crop added to the plan (US-HL-02 AC7). Only the crop's own containers can be chosen (AC4).
     */
    static HarvestPlanItem added(
            HarvestPlan plan, UUID cropId, Set<UUID> cropContainerIds, PlanItemDetails details) {
        if (details.hasQuantity()) {
            rejectContainerOfAnotherCrop(details.containerId(), cropContainerIds, null);
        }
        HarvestPlanItem item = new HarvestPlanItem(
                plan.getOrganisationId(),
                plan.getId(),
                cropId,
                details.status(),
                details.containerCount(),
                details.containerId());
        item.note = details.note();
        return item;
    }

    /**
     * The same crop, status and quantity on another week's plan (US-HL-01 AC1). The note is not
     * copied: it tells the kitchens about one week.
     */
    HarvestPlanItem copyTo(HarvestPlan plan) {
        return new HarvestPlanItem(getOrganisationId(), plan.getId(), cropId, status, containerCount, containerId);
    }

    /**
     * Sets what is in the change and leaves the rest (US-HL-02, #175). A newly chosen container must
     * be one of the crop's (AC4). The item's current container may stay, even if it has since been
     * unlinked from the crop, so the gardener can change the number on a copied item without
     * choosing again.
     */
    void change(SingleItemChange change, Set<UUID> cropContainerIds) {
        if (change.setsQuantity()) {
            rejectContainerOfAnotherCrop(change.containerId(), cropContainerIds, containerId);
            containerCount = change.containerCount();
            containerId = change.containerId();
        }
        if (change.setsStatus()) {
            status = change.status();
        }
        if (change.setsNote()) {
            note = change.note().isEmpty() ? null : change.note();
        }
    }

    /**
     * Sets only the status or only the quantity, as for several crops at once (US-HL-04). A crop that
     * cannot use the container is left as it is.
     *
     * @return whether the item was changed
     */
    boolean changeIfPossible(PlanItemChange change, Set<UUID> cropContainerIds) {
        if (!change.setsQuantity()) {
            status = change.status();
            return true;
        }
        if (!canUse(change.containerId(), cropContainerIds, containerId)) {
            return false;
        }
        containerCount = change.containerCount();
        containerId = change.containerId();
        return true;
    }

    /** Removes the crop from the plan, keeping the row with who removed it and when (AC7, BR-10). */
    void markDeleted(UUID userId, Instant at) {
        deletedBy = Objects.requireNonNull(userId);
        deletedAt = Objects.requireNonNull(at);
    }

    private static void rejectContainerOfAnotherCrop(
            UUID container, Set<UUID> cropContainerIds, UUID currentContainerId) {
        if (!canUse(container, cropContainerIds, currentContainerId)) {
            throw new InvalidValueException(CONTAINER_NOT_FOR_CROP);
        }
    }

    /** One of the crop's containers, or the item's current one, even if it has since been unlinked. */
    private static boolean canUse(UUID container, Set<UUID> cropContainerIds, UUID currentContainerId) {
        return container.equals(currentContainerId) || cropContainerIds.contains(container);
    }

    UUID getHarvestPlanId() {
        return harvestPlanId;
    }

    UUID getCropId() {
        return cropId;
    }

    HarvestPlanItemStatus getStatus() {
        return status;
    }

    /** The number of containers, or {@code null} when the item has no quantity. */
    Integer getContainerCount() {
        return containerCount;
    }

    /** The container of the quantity, or {@code null} when the item has no quantity. */
    UUID getContainerId() {
        return containerId;
    }

    /** The note to the kitchens, or {@code null} when there is none. */
    String getNote() {
        return note;
    }

    Instant getDeletedAt() {
        return deletedAt;
    }

    UUID getDeletedBy() {
        return deletedBy;
    }
}
