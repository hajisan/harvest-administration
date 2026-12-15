package dk.harvestadmin.weighing;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface WeighingRepository extends JpaRepository<Weighing, UUID> {

    /** The organisation's weighings on the day, the newest first (ADR-0005). */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.weighedOn = :day
            order by w.createdAt desc
            """)
    List<Weighing> findOnDay(UUID organisationId, LocalDate day);

    /** The customer's weighings from one day to another, both included (ADR-0005). */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.customerId = :customerId
              and w.weighedOn between :from and :to
            """)
    List<Weighing> findForCustomerBetween(UUID organisationId, UUID customerId, LocalDate from, LocalDate to);

    /** The weighing imported from the spreadsheet cell of the crop, customer and day, if any. */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.customerId = :customerId and w.cropId = :cropId
              and w.weighedOn = :day and w.source = dk.harvestadmin.weighing.WeighingSource.SPREADSHEET
            """)
    Optional<Weighing> findSpreadsheetCell(UUID organisationId, UUID customerId, UUID cropId, LocalDate day);

    /** The weighings imported from the spreadsheet from one day to another, both included. */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId
              and w.source = dk.harvestadmin.weighing.WeighingSource.SPREADSHEET
              and w.weighedOn between :from and :to
            """)
    List<Weighing> findFromSpreadsheetBetween(UUID organisationId, LocalDate from, LocalDate to);

    /** The weighings made against the order lines, the oldest first (ADR-0005). */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.orderLineId in :orderLineIds
            order by w.createdAt, w.id
            """)
    List<Weighing> findOnOrderLines(UUID organisationId, Collection<UUID> orderLineIds);
}
