package dk.harvestadmin.harvestplans;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/** Items of a harvest plan that are not marked deleted, in one organisation (ADR-0005). */
interface HarvestPlanItemRepository extends JpaRepository<HarvestPlanItem, UUID> {

    @Query("""
            select i from HarvestPlanItem i
            where i.organisationId = :organisationId and i.harvestPlanId = :planId and i.deletedAt is null
            """)
    List<HarvestPlanItem> findByPlan(UUID organisationId, UUID planId);
}
