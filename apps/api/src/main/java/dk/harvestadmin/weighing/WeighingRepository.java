package dk.harvestadmin.weighing;

import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

interface WeighingRepository extends JpaRepository<Weighing, UUID> {

    /** The organisation's weighings on the day, the newest first (ADR-0005). */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.weighedOn = :day and w.deletedAt is null
            order by w.registeredAt desc
            """)
    List<Weighing> findOnDay(UUID organisationId, LocalDate day);

    /** The customer's weighings from one day to another, both included (ADR-0005). */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.customerId = :customerId
              and w.weighedOn between :from and :to and w.deletedAt is null
            """)
    List<Weighing> findForCustomerBetween(UUID organisationId, UUID customerId, LocalDate from, LocalDate to);

    /**
     * The weighing imported from the spreadsheet cell of the crop, customer and day, if any, also when
     * it is deleted, so running the import again reports the cell instead of creating it again.
     */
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
              and w.weighedOn between :from and :to and w.deletedAt is null
            """)
    List<Weighing> findFromSpreadsheetBetween(UUID organisationId, LocalDate from, LocalDate to);

    /**
     * The organisation's weighings from one day to another, both included, added up per day, crop
     * and customer in SQL. It is the one query behind every total of weighed grams and kr. in a
     * period: the overview per customer (US-OV-01) and per crop (US-OV-02) and the harvest record
     * (US-OV-05) add up its rows, so a deleted weighing is left out in one place only. Each amount
     * is rounded to øre before the sum (BR-06): PostgreSQL rounds a positive numeric half up, like
     * {@link Weighing#amount()}. A weighing without a price, missing or free, counts in grams and
     * adds nothing to the amount.
     */
    @Query(
            value = """
                    select weighed_on as "day",
                           crop_id as "cropId",
                           customer_id as "customerId",
                           count(*) as "weighings",
                           sum(net_grams) as "netGrams",
                           coalesce(sum(round(price_per_kg * net_grams / 1000, 2)), 0) as "amount",
                           count(*) filter (where price_status = 'MISSING') as "missingPriceWeighings",
                           coalesce(sum(net_grams) filter (where price_status = 'MISSING'), 0)
                               as "missingPriceGrams"
                    from weighing
                    where organisation_id = :organisationId and weighed_on between :from and :to
                      and deleted_at is null
                    group by weighed_on, crop_id, customer_id
                    """,
            nativeQuery = true)
    List<DayTotalRow> totalsPerDayCropAndCustomerBetween(UUID organisationId, LocalDate from, LocalDate to);

    /** A row of {@link #totalsPerDayCropAndCustomerBetween}. */
    interface DayTotalRow {
        LocalDate getDay();

        UUID getCropId();

        UUID getCustomerId();

        long getWeighings();

        long getNetGrams();

        BigDecimal getAmount();

        long getMissingPriceWeighings();

        long getMissingPriceGrams();
    }

    /**
     * One customer's weighings from one day to another, both included, added up per crop, price
     * status and price per kg (US-MO-01), by the same rules as {@link #totalsPerDayCropAndCustomerBetween}:
     * each amount is rounded to øre before the sum (BR-06), so the lines add up to the customer's
     * total exactly.
     */
    @Query(
            value = """
                    select crop_id as "cropId",
                           price_status as "priceStatus",
                           price_per_kg as "pricePerKg",
                           count(*) as "weighings",
                           sum(net_grams) as "netGrams",
                           coalesce(sum(round(price_per_kg * net_grams / 1000, 2)), 0) as "amount"
                    from weighing
                    where organisation_id = :organisationId and customer_id = :customerId
                      and weighed_on between :from and :to and deleted_at is null
                    group by crop_id, price_status, price_per_kg
                    """,
            nativeQuery = true)
    List<StatementLineRow> statementLinesBetween(UUID organisationId, UUID customerId, LocalDate from, LocalDate to);

    /**
     * The days from one day to another, both included, with at least one weighing for the customer
     * that is not deleted: its deliveries (D6, US-PR-07).
     */
    @Query("""
            select distinct w.weighedOn from Weighing w
            where w.organisationId = :organisationId and w.customerId = :customerId
              and w.weighedOn between :from and :to and w.deletedAt is null
            order by w.weighedOn
            """)
    List<LocalDate> daysWithWeighingsBetween(UUID organisationId, UUID customerId, LocalDate from, LocalDate to);

    /** A row of {@link #statementLinesBetween}. */
    interface StatementLineRow {
        UUID getCropId();

        String getPriceStatus();

        BigDecimal getPricePerKg();

        long getWeighings();

        long getNetGrams();

        BigDecimal getAmount();
    }

    /** The weighings made against the order lines, the oldest first (ADR-0005). */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.orderLineId in :orderLineIds and w.deletedAt is null
            order by w.registeredAt, w.id
            """)
    List<Weighing> findOnOrderLines(UUID organisationId, Collection<UUID> orderLineIds);

    /**
     * The weighing with the id in the organisation, if any, also when it is deleted (ADR-0005: other
     * organisations are not found).
     */
    Optional<Weighing> findByIdAndOrganisationId(UUID id, UUID organisationId);

    /**
     * The weighing like {@link #findByIdAndOrganisationId}, locked until the transaction ends, so two
     * changes to it are made one after the other and the second sees the first (#166). It must be the
     * transaction's first read of the weighing: one already read keeps its old values. A weighing is
     * locked before its order line, never after.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from Weighing w where w.id = :id and w.organisationId = :organisationId")
    Optional<Weighing> lockInOrganisation(UUID organisationId, UUID id);

    /**
     * The weighing registered with the device's key in the organisation, if any, also when it is
     * deleted (US-OF-01).
     */
    Optional<Weighing> findByOrganisationIdAndIdempotencyKey(UUID organisationId, UUID idempotencyKey);

    /**
     * Waits until no other transaction holds the lock on the key, and holds it until this one ends
     * (US-OF-01). Two requests with the same key then run one after the other, so the second finds
     * the first one's weighing. The unique index is the safety net.
     */
    @Query(
            value = "select count(*) from (select pg_advisory_xact_lock(hashtextextended(:lockKey, 0))) as locked",
            nativeQuery = true)
    long lockIdempotencyKey(String lockKey);

    /** Whether the order line has weighings that are not deleted (US-VE-02, US-VE-04). */
    @Query("""
            select count(w) > 0 from Weighing w
            where w.organisationId = :organisationId and w.orderLineId = :orderLineId and w.deletedAt is null
            """)
    boolean existsOnOrderLine(UUID organisationId, UUID orderLineId);

    /** The organisation's weighings missing a price, the oldest first (US-VE-03 AC1). */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId
              and w.priceStatus = dk.harvestadmin.weighing.PriceStatus.MISSING and w.deletedAt is null
            order by w.weighedOn, w.registeredAt, w.id
            """)
    List<Weighing> findMissingPrice(UUID organisationId);

    /**
     * The crop's weighings missing a price from one day to another, both included (BR-04), locked like
     * {@link #lockInOrganisation}. One that is being changed is waited for, and left out if it is no
     * longer missing a price for the crop. They are locked in the order of their ids, so two new
     * prices wait for each other instead of locking each other out.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.cropId = :cropId
              and w.priceStatus = dk.harvestadmin.weighing.PriceStatus.MISSING
              and w.weighedOn between :from and :to and w.deletedAt is null
            order by w.id
            """)
    List<Weighing> lockMissingPriceOfCropBetween(UUID organisationId, UUID cropId, LocalDate from, LocalDate to);

    /**
     * The customer's weighings of the crop missing a price from one day to another, both included
     * (BR-04), locked like {@link #lockMissingPriceOfCropBetween}.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.cropId = :cropId and w.customerId = :customerId
              and w.priceStatus = dk.harvestadmin.weighing.PriceStatus.MISSING
              and w.weighedOn between :from and :to and w.deletedAt is null
            order by w.id
            """)
    List<Weighing> lockMissingPriceOfCropAndCustomerBetween(
            UUID organisationId, UUID cropId, UUID customerId, LocalDate from, LocalDate to);
}
