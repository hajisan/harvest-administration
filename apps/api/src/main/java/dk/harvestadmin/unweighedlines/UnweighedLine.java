package dk.harvestadmin.unweighedlines;

import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;
import java.util.UUID;

/**
 * Something the customer is invoiced for that is not weighed, e.g. a bucket of flowers (US-MO-04):
 * a text, a quantity and a price per piece for a customer and a day. It is a registration and is
 * never removed: removing it marks it deleted. A change is made in place and records who and when.
 * The day and where it was registered never change.
 */
@Entity
@Table(name = "unweighed_line")
class UnweighedLine extends OrganisationOwnedEntity {

    static final int MAX_DESCRIPTION_LENGTH = 100;
    static final int MAX_QUANTITY = 9_999;
    static final int MAX_PRICE_INTEGER_DIGITS = 8;
    static final int MAX_PRICE_DECIMALS = 2;

    @Column(nullable = false)
    private UUID customerId;

    @Column(nullable = false, updatable = false)
    private LocalDate lineDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false)
    private UnweighedLineSource source;

    @Column(nullable = false)
    private String description;

    @Column(nullable = false)
    private int quantity;

    @Column(nullable = false)
    private BigDecimal unitPrice;

    @Column(updatable = false)
    private UUID idempotencyKey;

    @Column(nullable = false, updatable = false)
    private UUID createdBy;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    private UUID changedBy;

    private Instant changedAt;

    private Instant deletedAt;

    private UUID deletedBy;

    protected UnweighedLine() {
        // For JPA.
    }

    UnweighedLine(
            UUID organisationId,
            UUID idempotencyKey,
            UnweighedLineSource source,
            LocalDate lineDate,
            UnweighedLineValues values,
            UUID createdBy,
            Instant createdAt) {
        super(organisationId);
        this.idempotencyKey = idempotencyKey;
        this.source = Objects.requireNonNull(source);
        this.lineDate = Objects.requireNonNull(lineDate);
        this.createdBy = Objects.requireNonNull(createdBy);
        this.createdAt = Objects.requireNonNull(createdAt);
        setValues(values);
    }

    /** Changes the customer, the text, the quantity and the price per piece (AC5). */
    void change(UnweighedLineValues values, UUID userId, Instant at) {
        setValues(values);
        changedBy = Objects.requireNonNull(userId);
        changedAt = Objects.requireNonNull(at);
    }

    /** Marks the line deleted, so it no longer counts (AC5). The row stays (retention). */
    void delete(UUID userId, Instant at) {
        deletedBy = Objects.requireNonNull(userId);
        deletedAt = Objects.requireNonNull(at);
    }

    /**
     * The line's amount: the quantity times the price per piece. A price has at most two decimals,
     * so the product is exact in øre and is never rounded.
     */
    static BigDecimal amountOf(int quantity, BigDecimal unitPrice) {
        return unitPrice.multiply(BigDecimal.valueOf(quantity));
    }

    BigDecimal amount() {
        return amountOf(quantity, unitPrice);
    }

    private void setValues(UnweighedLineValues values) {
        customerId = Objects.requireNonNull(values.customerId());
        description = validDescription(values.description());
        quantity = validQuantity(values.quantity());
        unitPrice = validUnitPrice(values.unitPrice());
    }

    static String validDescription(String description) {
        String stripped = description == null ? "" : description.strip();
        if (stripped.isEmpty() || stripped.length() > MAX_DESCRIPTION_LENGTH) {
            throw new InvalidValueException(
                    "A line without a weighing needs a text of 1 to " + MAX_DESCRIPTION_LENGTH + " characters");
        }
        return stripped;
    }

    static int validQuantity(Integer quantity) {
        if (quantity == null || quantity < 1 || quantity > MAX_QUANTITY) {
            throw new InvalidValueException("The quantity is a whole number from 1 to " + MAX_QUANTITY);
        }
        return quantity;
    }

    static BigDecimal validUnitPrice(BigDecimal unitPrice) {
        if (unitPrice == null || unitPrice.signum() < 0) {
            throw new InvalidValueException("The price per piece is 0 kr. or more");
        }
        BigDecimal stripped = unitPrice.stripTrailingZeros();
        if (stripped.scale() > MAX_PRICE_DECIMALS || stripped.precision() - stripped.scale() > MAX_PRICE_INTEGER_DIGITS) {
            throw new InvalidValueException("The price per piece has at most " + MAX_PRICE_INTEGER_DIGITS
                    + " digits before and " + MAX_PRICE_DECIMALS + " after the decimal point");
        }
        return unitPrice.setScale(MAX_PRICE_DECIMALS);
    }

    UUID getCustomerId() {
        return customerId;
    }

    LocalDate getLineDate() {
        return lineDate;
    }

    UnweighedLineSource getSource() {
        return source;
    }

    String getDescription() {
        return description;
    }

    int getQuantity() {
        return quantity;
    }

    BigDecimal getUnitPrice() {
        return unitPrice;
    }

    UUID getIdempotencyKey() {
        return idempotencyKey;
    }

    Instant getCreatedAt() {
        return createdAt;
    }
}
