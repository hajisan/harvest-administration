package dk.harvestadmin.orders;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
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
}
