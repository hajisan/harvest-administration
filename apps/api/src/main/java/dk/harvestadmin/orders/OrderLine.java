package dk.harvestadmin.orders;

import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;
import java.util.UUID;

/**
 * A kitchen's order for one crop on one day: a number of one container and a note (US-BE-01). The
 * crop is a crop on the week's harvest plan. An order is a registration, so a cancelled line is
 * marked deleted with who and when and never removed (docs/design/data-model.md, retention).
 */
@Entity
@Table(name = "order_line")
class OrderLine extends OrganisationOwnedEntity {

    static final int MAX_CONTAINER_COUNT = 999;
    static final int MAX_NOTE_LENGTH = 500;

    @Column(name = "harvest_plan_item_id", nullable = false, updatable = false)
    private UUID harvestPlanItemId;

    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;

    @Column(name = "delivery_date", nullable = false, updatable = false)
    private LocalDate deliveryDate;

    @Column(name = "container_count", nullable = false)
    private int containerCount;

    @Column(name = "container_id", nullable = false)
    private UUID containerId;

    @Column(name = "note")
    private String note;

    @Column(name = "entered_by", nullable = false, updatable = false)
    private UUID enteredBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    /** Set by the database. Only used to sort, so it is never read back into the entity. */
    @Column(name = "entry_order", insertable = false, updatable = false)
    private Long entryOrder;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "deleted_by")
    private UUID deletedBy;

    @Column(name = "harvested_at")
    private Instant harvestedAt;

    @Column(name = "harvested_by")
    private UUID harvestedBy;

    @Column(name = "closed_at")
    private Instant closedAt;

    @Column(name = "closed_by")
    private UUID closedBy;

    protected OrderLine() {
        // For JPA.
    }

    OrderLine(
            UUID organisationId,
            UUID harvestPlanItemId,
            UUID customerId,
            LocalDate deliveryDate,
            Quantity quantity,
            String note,
            UUID enteredBy,
            Instant createdAt) {
        super(organisationId);
        this.harvestPlanItemId = Objects.requireNonNull(harvestPlanItemId);
        this.customerId = Objects.requireNonNull(customerId);
        this.deliveryDate = Objects.requireNonNull(deliveryDate);
        this.enteredBy = Objects.requireNonNull(enteredBy);
        this.createdAt = Objects.requireNonNull(createdAt);
        set(quantity, note);
    }

    /** Sets the quantity and the note. The container is checked against the crop by the service. */
    void change(Quantity quantity, String note) {
        set(quantity, note);
    }

    /** Whether the line already has this quantity and note, so saving it changes nothing. */
    boolean has(Quantity quantity, String note) {
        return quantity().equals(quantity) && Objects.equals(this.note, normalisedNote(note));
    }

    /** Cancels the line, keeping the row with who cancelled it and when. */
    void markDeleted(UUID userId, Instant at) {
        deletedBy = Objects.requireNonNull(userId);
        deletedAt = Objects.requireNonNull(at);
    }

    /**
     * Marks the line harvested by the gardener, or clears the mark so the line is ordered again
     * (US-DH-01 AC2, AC3). Marking a line that is already harvested keeps who harvested it first, so
     * a request sent twice changes nothing. The ordered quantity is never touched: the weighing is
     * what is invoiced (AC4).
     */
    void setHarvested(boolean harvested, UUID userId, Instant at) {
        if (!harvested) {
            harvestedAt = null;
            harvestedBy = null;
        } else if (harvestedAt == null) {
            harvestedBy = Objects.requireNonNull(userId);
            harvestedAt = Objects.requireNonNull(at);
        }
    }

    /**
     * Closes the line, so it counts as weighed although less was weighed than ordered, or reopens it
     * (US-VE-04). Closing a closed line keeps who closed it first, so a request sent twice changes
     * nothing. The service checks that the line has weighings.
     */
    void setClosed(boolean closed, UUID userId, Instant at) {
        if (!closed) {
            closedAt = null;
            closedBy = null;
        } else if (closedAt == null) {
            closedBy = Objects.requireNonNull(userId);
            closedAt = Objects.requireNonNull(at);
        }
    }

    /** A note without surrounding spaces, or {@code null} when it is empty. */
    static String normalisedNote(String note) {
        if (note == null || note.isBlank()) {
            return null;
        }
        String trimmed = note.strip();
        if (trimmed.length() > MAX_NOTE_LENGTH) {
            throw new InvalidValueException("A note has at most " + MAX_NOTE_LENGTH + " characters");
        }
        return trimmed;
    }

    private void set(Quantity quantity, String note) {
        if (quantity.containerCount() < 1 || quantity.containerCount() > MAX_CONTAINER_COUNT) {
            throw new InvalidValueException("An order is from 1 to " + MAX_CONTAINER_COUNT + " containers");
        }
        this.containerCount = quantity.containerCount();
        this.containerId = Objects.requireNonNull(quantity.containerId());
        this.note = normalisedNote(note);
    }

    Quantity quantity() {
        return new Quantity(containerCount, containerId);
    }

    UUID getHarvestPlanItemId() {
        return harvestPlanItemId;
    }

    UUID getCustomerId() {
        return customerId;
    }

    LocalDate getDeliveryDate() {
        return deliveryDate;
    }

    int getContainerCount() {
        return containerCount;
    }

    UUID getContainerId() {
        return containerId;
    }

    /** The note, or {@code null} when there is none. */
    String getNote() {
        return note;
    }

    boolean isHarvested() {
        return harvestedAt != null;
    }

    /** When the line was marked harvested, or {@code null} when it is not. */
    Instant getHarvestedAt() {
        return harvestedAt;
    }

    /** Who marked the line harvested, or {@code null} when it is not. */
    UUID getHarvestedBy() {
        return harvestedBy;
    }

    boolean isClosed() {
        return closedAt != null;
    }
}
