package dk.harvestadmin.harvestplans;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/** Harvest plans that are not marked deleted, in one organisation (ADR-0005). */
interface HarvestPlanRepository extends JpaRepository<HarvestPlan, UUID> {

    @Query("""
            select p from HarvestPlan p
            where p.id = :id and p.organisationId = :organisationId and p.deletedAt is null
            """)
    Optional<HarvestPlan> findInOrganisation(UUID id, UUID organisationId);

    /**
     * The plan, locked until the transaction ends. Adding an item locks its plan for sharing through
     * the foreign key, so while the plan is locked nobody else adds a crop to it. Native, because
     * Hibernate's pessimistic lock is {@code FOR NO KEY UPDATE}, which the foreign key does not wait for.
     */
    @Query(
            value = """
                    select * from harvest_plan
                    where id = :id and organisation_id = :organisationId and deleted_at is null
                    for update
                    """,
            nativeQuery = true)
    Optional<HarvestPlan> findInOrganisationForUpdate(UUID id, UUID organisationId);

    /** The newest week first. */
    @Query("""
            select p from HarvestPlan p
            where p.organisationId = :organisationId and p.deletedAt is null
            order by p.isoYear desc, p.isoWeek desc
            """)
    List<HarvestPlan> findAllInOrganisation(UUID organisationId);

    @Query("""
            select p from HarvestPlan p
            where p.organisationId = :organisationId and p.isoYear = :isoYear and p.isoWeek = :isoWeek
              and p.deletedAt is null
            """)
    Optional<HarvestPlan> findByWeek(UUID organisationId, int isoYear, int isoWeek);
}
