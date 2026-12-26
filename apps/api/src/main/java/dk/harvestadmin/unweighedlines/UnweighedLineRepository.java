package dk.harvestadmin.unweighedlines;

import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

interface UnweighedLineRepository extends JpaRepository<UnweighedLine, UUID> {

    /**
     * The line with the id in the organisation, if it is not deleted (ADR-0005), locked until the
     * transaction ends. Two changes to it are then made one after the other, and one that waited for
     * a removal finds no line (#166). It must be the transaction's first read of the line.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select l from UnweighedLine l
            where l.id = :id and l.organisationId = :organisationId and l.deletedAt is null
            """)
    Optional<UnweighedLine> lockCounting(UUID organisationId, UUID id);

    /** The lines registered in Vejning on the day that are not deleted, in the order they were registered. */
    @Query("""
            select l from UnweighedLine l
            where l.organisationId = :organisationId and l.lineDate = :day and l.source = :source
              and l.deletedAt is null
            order by l.createdAt, l.id
            """)
    List<UnweighedLine> findCountingOn(UUID organisationId, LocalDate day, UnweighedLineSource source);

    /** The customer's lines that are not deleted from one day to another, both included, in date order. */
    @Query("""
            select l from UnweighedLine l
            where l.organisationId = :organisationId and l.customerId = :customerId
              and l.lineDate between :from and :to and l.deletedAt is null
            order by l.lineDate, l.createdAt, l.id
            """)
    List<UnweighedLine> findCountingBetween(UUID organisationId, UUID customerId, LocalDate from, LocalDate to);

    /** The line registered with the key in the organisation, also if it has been deleted since. */
    Optional<UnweighedLine> findByOrganisationIdAndIdempotencyKey(UUID organisationId, UUID idempotencyKey);

    /**
     * Locks the key until the transaction ends, so a second request with the same key waits for the
     * first and then finds its line. The unique index is the safety net.
     */
    @Query(
            value = "select count(*) from (select pg_advisory_xact_lock(hashtextextended(:lockKey, 0))) as locked",
            nativeQuery = true)
    long lockIdempotencyKey(String lockKey);
}
