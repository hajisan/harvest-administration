package dk.harvestadmin.harvestplans;

import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * One crop on a week's harvest plan: its status and the quantity as number × container (D5 in
 * docs/design/data-model.md). The quantity is optional, e.g. for a paused crop. Like the plan, an
 * item is marked deleted and never removed.
 */
@Entity
@Table(name = "harvest_plan_item")
class HarvestPlanItem extends OrganisationOwnedEntity {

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

    /** The same crop, status and quantity on another week's plan (AC1). */
    HarvestPlanItem copyTo(HarvestPlan plan) {
        return new HarvestPlanItem(getOrganisationId(), plan.getId(), cropId, status, containerCount, containerId);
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
}
