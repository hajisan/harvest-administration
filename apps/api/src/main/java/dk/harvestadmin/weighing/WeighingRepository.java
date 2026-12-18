package dk.harvestadmin.weighing;

import java.math.BigDecimal;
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
            where w.organisationId = :organisationId and w.weighedOn = :day and w.deletedAt is null
            order by w.createdAt desc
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
     * The organisation's weighings from one day to another, both included, added up per customer in
     * SQL (US-OV-01). Each amount is rounded to øre before the sum (BR-06): PostgreSQL rounds a
     * positive numeric half up, like {@link Weighing#amount()}. A weighing without a price, missing
     * or free, adds nothing to the amount.
     */
    @Query(
            value = """
                    select customer_id as "customerId",
                           count(*) as "weighings",
                           sum(net_grams) as "netGrams",
                           coalesce(sum(round(price_per_kg * net_grams / 1000, 2)), 0) as "amount",
                           count(*) filter (where price_status = 'MISSING') as "missingPriceWeighings",
                           coalesce(sum(net_grams) filter (where price_status = 'MISSING'), 0)
                               as "missingPriceGrams"
                    from weighing
                    where organisation_id = :organisationId and weighed_on between :from and :to
                      and deleted_at is null
                    group by customer_id
                    """,
            nativeQuery = true)
    List<PeriodTotalRow> totalsPerCustomerBetween(UUID organisationId, LocalDate from, LocalDate to);

    /** A row of {@link #totalsPerCustomerBetween}. */
    interface PeriodTotalRow {
        UUID getCustomerId();

        long getWeighings();

        long getNetGrams();

        BigDecimal getAmount();

        long getMissingPriceWeighings();

        long getMissingPriceGrams();
    }

    /**
     * The organisation's weighings from one day to another, both included, added up per crop and
     * customer in SQL (US-OV-02), by the same rules as {@link #totalsPerCustomerBetween}, so the
     * crops' lines of a customer add up to the customer's total.
     */
    @Query(
            value = """
                    select crop_id as "cropId",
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
                    group by crop_id, customer_id
                    """,
            nativeQuery = true)
    List<CropPeriodTotalRow> totalsPerCropAndCustomerBetween(UUID organisationId, LocalDate from, LocalDate to);

    /** A row of {@link #totalsPerCropAndCustomerBetween}. */
    interface CropPeriodTotalRow extends PeriodTotalRow {
        UUID getCropId();
    }

    /**
     * One customer's weighings from one day to another, both included, added up per crop, price
     * status and price per kg (US-MO-01), by the same rules as {@link #totalsPerCustomerBetween}:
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
            order by w.createdAt, w.id
            """)
    List<Weighing> findOnOrderLines(UUID organisationId, Collection<UUID> orderLineIds);

    /**
     * The weighing with the id in the organisation, if any, also when it is deleted (ADR-0005: other
     * organisations are not found).
     */
    Optional<Weighing> findByIdAndOrganisationId(UUID id, UUID organisationId);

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
            order by w.weighedOn, w.createdAt, w.id
            """)
    List<Weighing> findMissingPrice(UUID organisationId);

    /** The crop's weighings missing a price from one day to another, both included (BR-04). */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.cropId = :cropId
              and w.priceStatus = dk.harvestadmin.weighing.PriceStatus.MISSING
              and w.weighedOn between :from and :to and w.deletedAt is null
            """)
    List<Weighing> findMissingPriceOfCropBetween(UUID organisationId, UUID cropId, LocalDate from, LocalDate to);

    /** The customer's weighings of the crop missing a price from one day to another, both included (BR-04). */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.cropId = :cropId and w.customerId = :customerId
              and w.priceStatus = dk.harvestadmin.weighing.PriceStatus.MISSING
              and w.weighedOn between :from and :to and w.deletedAt is null
            """)
    List<Weighing> findMissingPriceOfCropAndCustomerBetween(
            UUID organisationId, UUID cropId, UUID customerId, LocalDate from, LocalDate to);
}
