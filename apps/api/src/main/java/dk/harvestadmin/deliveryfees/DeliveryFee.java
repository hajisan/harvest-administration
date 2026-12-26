package dk.harvestadmin.deliveryfees;

import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * The mark that a customer's produce was delivered by the gardener on a day, so the monthly
 * statement charges the delivery fee for it (US-PR-07, D6). It carries no amount: the amount is the
 * rate valid on the day. It is a registration and is never removed: removing the fee marks the row
 * deleted, and setting it again creates a new one. The repository writes it with SQL, so setting
 * the fee twice at once still gives one row.
 */
@Entity
@Table(name = "delivery_fee")
class DeliveryFee extends OrganisationOwnedEntity {

    @Column(nullable = false, updatable = false)
    private UUID customerId;

    @Column(nullable = false, updatable = false)
    private LocalDate deliveredOn;

    @Column(nullable = false, updatable = false)
    private UUID createdBy;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    private Instant deletedAt;

    private UUID deletedBy;

    protected DeliveryFee() {
        // For JPA.
    }

    UUID getCustomerId() {
        return customerId;
    }

    LocalDate getDeliveredOn() {
        return deliveredOn;
    }
}
