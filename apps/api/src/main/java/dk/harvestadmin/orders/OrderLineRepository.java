package dk.harvestadmin.orders;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

/** Order lines that are not marked deleted, in one organisation (ADR-0005). */
interface OrderLineRepository extends JpaRepository<OrderLine, UUID> {

    /** Every customer's lines for the plan items, in the order they were entered. */
    @Query("""
            select l from OrderLine l
            where l.organisationId = :organisationId and l.harvestPlanItemId in :itemIds and l.deletedAt is null
            order by l.entryOrder
            """)
    List<OrderLine> findByItems(UUID organisationId, Collection<UUID> itemIds);

    /** Every customer's lines for one crop and day: one cell of the week grid. */
    @Query("""
            select l from OrderLine l
            where l.organisationId = :organisationId and l.harvestPlanItemId = :itemId
              and l.deliveryDate = :day and l.deletedAt is null
            order by l.entryOrder
            """)
    List<OrderLine> findCell(UUID organisationId, UUID itemId, LocalDate day);

    @Query("""
            select count(l) > 0 from OrderLine l
            where l.organisationId = :organisationId and l.harvestPlanItemId = :itemId and l.deletedAt is null
            """)
    boolean existsForItem(UUID organisationId, UUID itemId);

    /** Those of the plan items that have lines, for any customer. */
    @Query("""
            select distinct l.harvestPlanItemId from OrderLine l
            where l.organisationId = :organisationId and l.harvestPlanItemId in :itemIds and l.deletedAt is null
            """)
    Set<UUID> findItemsWithLines(UUID organisationId, Collection<UUID> itemIds);

    /** Every customer's lines for the day: today's harvest (US-DH-01). */
    @Query("""
            select l from OrderLine l
            where l.organisationId = :organisationId and l.deliveryDate = :day and l.deletedAt is null
            order by l.entryOrder
            """)
    List<OrderLine> findOnDay(UUID organisationId, LocalDate day);

    /** The first day after the given day that has lines, if any. */
    @Query("""
            select min(l.deliveryDate) from OrderLine l
            where l.organisationId = :organisationId and l.deliveryDate > :day and l.deletedAt is null
            """)
    Optional<LocalDate> findNextDayWithLines(UUID organisationId, LocalDate day);

    /** A line that is not marked deleted, in the organisation. */
    @Query("""
            select l from OrderLine l
            where l.id = :id and l.organisationId = :organisationId and l.deletedAt is null
            """)
    Optional<OrderLine> findInOrganisation(UUID organisationId, UUID id);

    /**
     * A line that is not marked deleted, in the organisation, locked until the transaction ends, so
     * weighing a line and undoing its harvested mark cannot pass each other (US-VE-04).
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select l from OrderLine l
            where l.id = :id and l.organisationId = :organisationId and l.deletedAt is null
            """)
    Optional<OrderLine> lockInOrganisation(UUID organisationId, UUID id);
}
