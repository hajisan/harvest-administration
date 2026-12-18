package dk.harvestadmin.deliveryfees;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface DeliveryFeeRepository extends JpaRepository<DeliveryFee, UUID> {

    /** The fees that count, set and not removed, from one day to another, both included (ADR-0005). */
    @Query("""
            select f from DeliveryFee f
            where f.organisationId = :organisationId and f.deliveredOn between :from and :to and f.deletedAt is null
            """)
    List<DeliveryFee> findSetBetween(UUID organisationId, LocalDate from, LocalDate to);

    /**
     * Sets the fee for the customer and day, unless it is already set. The unique index on fees that
     * are not deleted decides, so two devices setting it at once give one fee and no error.
     */
    @Modifying
    @Query(
            value = """
                    insert into delivery_fee (organisation_id, customer_id, delivered_on, created_by, created_at)
                    values (:organisationId, :customerId, :day, :userId, :at)
                    on conflict (customer_id, delivered_on) where deleted_at is null do nothing
                    """,
            nativeQuery = true)
    void insertIfNotSet(UUID organisationId, UUID customerId, LocalDate day, UUID userId, Instant at);

    /** Marks the customer's fee on the day deleted, if it is set. */
    @Modifying
    @Query("""
            update DeliveryFee f set f.deletedAt = :at, f.deletedBy = :userId
            where f.organisationId = :organisationId and f.customerId = :customerId and f.deliveredOn = :day
              and f.deletedAt is null
            """)
    void markDeleted(UUID organisationId, UUID customerId, LocalDate day, UUID userId, Instant at);
}
