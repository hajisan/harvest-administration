package dk.harvestadmin.harvestplans;

import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * The harvest plan for one ISO week (US-HL-01): what the gardener expects can be harvested and
 * ordered that week. There is one plan per week in an organisation. A plan is a registration, so
 * it is never deleted from the database: {@code deletedAt} marks it, and queries leave it out.
 */
@Entity
@Table(name = "harvest_plan")
class HarvestPlan extends OrganisationOwnedEntity {

    @Column(name = "iso_year", nullable = false, updatable = false)
    private int isoYear;

    @Column(name = "iso_week", nullable = false, updatable = false)
    private int isoWeek;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "deleted_by")
    private UUID deletedBy;

    protected HarvestPlan() {
        // For JPA.
    }

    HarvestPlan(UUID organisationId, PlanWeek week) {
        super(organisationId);
        this.isoYear = week.isoYear();
        this.isoWeek = week.isoWeek();
    }

    PlanWeek getWeek() {
        return new PlanWeek(isoYear, isoWeek);
    }
}
