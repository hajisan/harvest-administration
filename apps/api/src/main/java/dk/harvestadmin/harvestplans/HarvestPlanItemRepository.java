package dk.harvestadmin.harvestplans;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

/** Items of a harvest plan that are not marked deleted, in one organisation (ADR-0005). */
interface HarvestPlanItemRepository extends JpaRepository<HarvestPlanItem, UUID> {

    @Query("""
            select i from HarvestPlanItem i
            where i.organisationId = :organisationId and i.harvestPlanId = :planId and i.deletedAt is null
            """)
    List<HarvestPlanItem> findByPlan(UUID organisationId, UUID planId);

    /**
     * The item, locked until the transaction ends ({@code SELECT ... FOR UPDATE}). A gardener who
     * changes an item while another removes it waits, and then finds it removed (404), so the
     * change never brings the removed row back.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select i from HarvestPlanItem i
            where i.id = :id and i.organisationId = :organisationId and i.harvestPlanId = :planId
              and i.deletedAt is null
            """)
    Optional<HarvestPlanItem> findInPlanForUpdate(UUID organisationId, UUID planId, UUID id);

    /**
     * The plan's items for the crops, locked like {@link #findInPlanForUpdate}. They are locked in the
     * order of their ids, so two gardeners changing the same crops at once wait for each other
     * instead of locking each other out.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select i from HarvestPlanItem i
            where i.organisationId = :organisationId and i.harvestPlanId = :planId and i.cropId in :cropIds
              and i.deletedAt is null
            order by i.id
            """)
    List<HarvestPlanItem> findCropsInPlanForUpdate(UUID organisationId, UUID planId, Collection<UUID> cropIds);

    /** The item in the organisation, whatever plan it is on, locked like {@link #findInPlanForUpdate}. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select i from HarvestPlanItem i
            where i.id = :id and i.organisationId = :organisationId and i.deletedAt is null
            """)
    Optional<HarvestPlanItem> findInOrganisationForUpdate(UUID organisationId, UUID id);

    /**
     * The items in the organisation by id, also those marked deleted, so an order line can always
     * show its crop (US-DH-01).
     */
    @Query("""
            select i from HarvestPlanItem i
            where i.organisationId = :organisationId and i.id in :ids
            """)
    List<HarvestPlanItem> findIncludingRemoved(UUID organisationId, Collection<UUID> ids);
}
