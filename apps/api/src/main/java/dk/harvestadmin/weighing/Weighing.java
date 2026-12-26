package dk.harvestadmin.weighing;

import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;
import java.util.UUID;

/**
 * One registration at the scale: a crop for a customer on a day, with the gross weight, the tare of
 * the containers and the net weight that is invoiced (US-VE-01, docs/design/data-model.md).
 *
 * <p>The tare and the price per kg are copies made when the weighing is registered, so changing a
 * container or a price later never changes a weighing (AC10, AC11). Without a valid price the
 * weighing is still saved and marked {@link PriceStatus#MISSING} (AC5). Only such a weighing gets a
 * price later, or is marked free (US-VE-03).
 *
 * <p>A weighing registered wrongly can be corrected, and deleted and restored (US-VE-02). It is never
 * removed: a deleted weighing keeps its row with who and when, and its history is in
 * {@link WeighingRevision}.
 */
@Entity
@Table(name = "weighing")
public class Weighing extends OrganisationOwnedEntity {

    /** Heavier than anything weighed in one go at the farm, so a typo such as an extra zero is caught. */
    static final int MAX_GROSS_GRAMS = 100_000;

    static final String NET_NOT_ABOVE_ZERO = "The net weight must be above 0 g";
    static final String NOT_MISSING_PRICE = "The weighing is not missing a price";
    static final String HAS_PRICE = "The weighing has a price";
    static final String KEY_FIXED =
            "The crop and the customer of a weighing on an order line or from the spreadsheet cannot be changed";
    static final String DELETED = "The weighing is deleted";
    static final String NOT_DELETED = "The weighing is not deleted";

    private static final BigDecimal GRAMS_PER_KG = BigDecimal.valueOf(1000);

    @Column(name = "crop_id", nullable = false)
    private UUID cropId;

    @Column(name = "customer_id", nullable = false)
    private UUID customerId;

    @Column(name = "weighed_on", nullable = false, updatable = false)
    private LocalDate weighedOn;

    @Column(name = "container_id")
    private UUID containerId;

    @Column(name = "container_count", nullable = false)
    private int containerCount;

    @Column(name = "tare_grams_each", nullable = false)
    private int tareGramsEach;

    @Column(name = "gross_grams", nullable = false)
    private int grossGrams;

    @Column(name = "net_grams", nullable = false)
    private int netGrams;

    /** Set later only when a weighing missing a price gets one (US-VE-03). */
    @Column(name = "price_per_kg")
    private BigDecimal pricePerKg;

    @Column(name = "price_status", nullable = false)
    @Enumerated(EnumType.STRING)
    private PriceStatus priceStatus;

    @Column(name = "created_by", nullable = false, updatable = false)
    private UUID createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    /** When it was made on the device, which can be before the server received it (US-OF-02). */
    @Column(name = "registered_at", nullable = false, updatable = false)
    private Instant registeredAt;

    @Column(nullable = false, updatable = false)
    @Enumerated(EnumType.STRING)
    private WeighingSource source;

    @Column(name = "order_line_id", updatable = false)
    private UUID orderLineId;

    /** The key the device made for the entry, so saving it again finds this weighing (US-OF-01). */
    @Column(name = "idempotency_key", updatable = false)
    private UUID idempotencyKey;

    /** Set while the weighing is deleted: it is kept for the organic inspection but no longer counts. */
    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "deleted_by")
    private UUID deletedBy;

    protected Weighing() {
        // For JPA.
    }

    /**
     * A new weighing. The net weight is the gross weight minus the tare and must be above 0 g
     * (AC1 to AC3). {@code pricePerKg} is the price valid for the crop and customer on the day, or
     * {@code null} if there is none (AC4, AC5).
     */
    Weighing(
            UUID organisationId,
            UUID cropId,
            UUID customerId,
            LocalDate weighedOn,
            Tare tare,
            int grossGrams,
            BigDecimal pricePerKg,
            UUID createdBy,
            Instant createdAt) {
        this(
                organisationId,
                null,
                null,
                cropId,
                customerId,
                weighedOn,
                tare,
                grossGrams,
                pricePerKg,
                createdBy,
                createdAt,
                createdAt);
    }

    /**
     * A new weighing at the scale against the kitchen's order line it weighs (US-VE-04), or a direct
     * registration when {@code orderLineId} is {@code null}. The crop and the customer are the
     * line's. {@code idempotencyKey} is the device's key for the entry (US-OF-01), and
     * {@code registeredAt} is when it was made on the device (US-OF-02).
     */
    Weighing(
            UUID organisationId,
            UUID idempotencyKey,
            UUID orderLineId,
            UUID cropId,
            UUID customerId,
            LocalDate weighedOn,
            Tare tare,
            int grossGrams,
            BigDecimal pricePerKg,
            UUID createdBy,
            Instant createdAt,
            Instant registeredAt) {
        this(
                organisationId,
                cropId,
                customerId,
                weighedOn,
                tare,
                validGross(grossGrams),
                netOf(grossGrams, tare),
                pricePerKg,
                createdBy,
                createdAt,
                WeighingSource.SCALE);
        this.idempotencyKey = idempotencyKey;
        this.orderLineId = orderLineId;
        this.registeredAt = Objects.requireNonNull(registeredAt);
    }

    private Weighing(
            UUID organisationId,
            UUID cropId,
            UUID customerId,
            LocalDate weighedOn,
            Tare tare,
            int grossGrams,
            int netGrams,
            BigDecimal pricePerKg,
            UUID createdBy,
            Instant createdAt,
            WeighingSource source) {
        super(organisationId);
        this.cropId = Objects.requireNonNull(cropId);
        this.customerId = Objects.requireNonNull(customerId);
        this.weighedOn = Objects.requireNonNull(weighedOn);
        this.containerId = tare.containerId();
        this.containerCount = tare.containerCount();
        this.tareGramsEach = tare.gramsEach();
        this.grossGrams = grossGrams;
        this.netGrams = netGrams;
        this.pricePerKg = pricePerKg;
        this.priceStatus = pricePerKg == null ? PriceStatus.MISSING : PriceStatus.PRICED;
        this.createdBy = Objects.requireNonNull(createdBy);
        this.createdAt = Objects.requireNonNull(createdAt);
        this.registeredAt = createdAt;
        this.source = source;
    }

    /**
     * A weighing read from a day cell of the farm's spreadsheet (US-IM-01). The cell holds the net
     * grams of the day, weighed without a known container, so nothing is subtracted. The price is
     * the one typed in the sheet for the week, kept as it was so the totals match the sheet (BR-04),
     * or {@code null} if the sheet has none (AC3).
     *
     * <p>The limit on a single weighing at the scale does not apply: a cell is the whole day's
     * harvest of the crop for the customer, which can be more than one weighing.
     */
    static Weighing fromSpreadsheet(UUID organisationId, SpreadsheetWeighing cell, UUID createdBy, Instant createdAt) {
        if (cell.netGrams() <= 0) {
            throw new InvalidValueException(NET_NOT_ABOVE_ZERO);
        }
        return new Weighing(
                organisationId,
                cell.cropId(),
                cell.customerId(),
                cell.weighedOn(),
                Tare.none(),
                cell.netGrams(),
                cell.netGrams(),
                cell.pricePerKg(),
                createdBy,
                createdAt,
                WeighingSource.SPREADSHEET);
    }

    /** Looks up the price per kg of a crop for a customer on a day, or {@code null} if it has none. */
    @FunctionalInterface
    interface PriceLookup {
        BigDecimal priceFor(UUID cropId, UUID customerId, LocalDate day);
    }

    /**
     * Corrects what was registered wrongly (US-VE-02 AC1). The day is never changed.
     *
     * <p>The price follows BR-04: a new weight or container keeps the price the weighing has, so only
     * the amount follows the new net weight. A new crop or customer is another sale, so the price is
     * looked up again for the weighing's day, and a mark as free is dropped with it. A weighing on an
     * order line has the line's crop and customer, and an imported weighing is its spreadsheet cell,
     * so for those the crop and the customer cannot change.
     */
    void correct(UUID cropId, UUID customerId, Tare tare, int grossGrams, PriceLookup prices) {
        requireNotDeleted();
        boolean newSale = changesCropOrCustomer(cropId, customerId);
        if (newSale && cropAndCustomerFixed()) {
            throw new ConflictException(KEY_FIXED);
        }
        int gross = source == WeighingSource.SCALE ? validGross(grossGrams) : grossGrams;
        int net = netOf(gross, tare);
        this.cropId = Objects.requireNonNull(cropId);
        this.customerId = Objects.requireNonNull(customerId);
        this.containerId = tare.containerId();
        this.containerCount = tare.containerCount();
        this.tareGramsEach = tare.gramsEach();
        this.grossGrams = gross;
        this.netGrams = net;
        if (newSale) {
            this.pricePerKg = prices.priceFor(cropId, customerId, weighedOn);
            this.priceStatus = pricePerKg == null ? PriceStatus.MISSING : PriceStatus.PRICED;
        }
    }

    /**
     * A weighing on an order line has the line's crop and customer, and an imported weighing is the
     * spreadsheet cell of its crop and customer, so neither can be corrected to another crop or
     * customer (US-VE-02). The web app reads this to lock the two choices.
     */
    public boolean cropAndCustomerFixed() {
        return orderLineId != null || source == WeighingSource.SPREADSHEET;
    }

    /** Whether a correction to this crop and customer makes the weighing another sale. */
    boolean changesCropOrCustomer(UUID newCropId, UUID newCustomerId) {
        return !this.cropId.equals(newCropId) || !this.customerId.equals(newCustomerId);
    }

    /** Marks the weighing deleted, so it no longer counts, keeping who and when (US-VE-02 AC2). */
    void markDeleted(UUID userId, Instant at) {
        requireNotDeleted();
        this.deletedBy = Objects.requireNonNull(userId);
        this.deletedAt = Objects.requireNonNull(at);
    }

    /** Undoes a deletion, so the weighing counts again (US-VE-02 AC4). */
    void restore() {
        if (deletedAt == null) {
            throw new ConflictException(NOT_DELETED);
        }
        this.deletedAt = null;
        this.deletedBy = null;
    }

    private void requireNotDeleted() {
        if (deletedAt != null) {
            throw new ConflictException(DELETED);
        }
    }

    /** What a correction or a new price can change, for the history (BR-10). */
    WeighingValues values() {
        return new WeighingValues(
                cropId,
                customerId,
                containerId,
                containerCount,
                tareGramsEach,
                grossGrams,
                netGrams,
                pricePerKg,
                priceStatus);
    }

    private static int validGross(int grossGrams) {
        if (grossGrams <= 0 || grossGrams > MAX_GROSS_GRAMS) {
            throw new InvalidValueException("The gross weight must be between 1 and " + MAX_GROSS_GRAMS + " g");
        }
        return grossGrams;
    }

    /** What is left when the empty containers are subtracted. Nothing left is a mistake (AC3). */
    static int netOf(int grossGrams, Tare tare) {
        int net = grossGrams - tare.totalGrams();
        if (net <= 0) {
            throw new InvalidValueException(NET_NOT_ABOVE_ZERO);
        }
        return net;
    }

    /**
     * Gives a weighing that is missing a price the price per kg, e.g. from a price created later for
     * its day (BR-04, US-VE-03 AC2). A weighing with a price keeps it, and one marked free stays free:
     * only "Mangler pris" is resolved this way.
     */
    void receivePrice(BigDecimal price) {
        requireNotDeleted();
        if (priceStatus != PriceStatus.MISSING) {
            throw new ConflictException(NOT_MISSING_PRICE);
        }
        this.pricePerKg = Objects.requireNonNull(price);
        this.priceStatus = PriceStatus.PRICED;
    }

    /**
     * Marks a weighing free on purpose, e.g. a sample, so it counts as 0 kr. and no longer misses a
     * price (US-VE-03 AC3), or undoes the mark. Marking twice changes nothing. A weighing with a price
     * is never made free: its price was valid on its day.
     */
    void markFree(boolean free) {
        requireNotDeleted();
        if (priceStatus == PriceStatus.PRICED) {
            throw new ConflictException(HAS_PRICE);
        }
        this.priceStatus = free ? PriceStatus.FREE : PriceStatus.MISSING;
    }

    /**
     * The net weight in kg times the price per kg, rounded to øre (AC4). A weighing that is missing
     * a price counts as 0 kr. until it gets one, and a free weighing counts as 0 kr.
     */
    public BigDecimal amount() {
        return amountOf(netGrams, pricePerKg);
    }

    /** Net grams in kg times the price per kg, rounded to øre half up, or 0 kr. without a price (BR-06). */
    static BigDecimal amountOf(int netGrams, BigDecimal pricePerKg) {
        if (pricePerKg == null) {
            return BigDecimal.ZERO.setScale(2);
        }
        return pricePerKg.multiply(BigDecimal.valueOf(netGrams)).divide(GRAMS_PER_KG, 2, RoundingMode.HALF_UP);
    }

    public UUID getCropId() {
        return cropId;
    }

    public UUID getCustomerId() {
        return customerId;
    }

    public LocalDate getWeighedOn() {
        return weighedOn;
    }

    /** The container on the scale, or {@code null} if the produce was weighed without one. */
    public UUID getContainerId() {
        return containerId;
    }

    public int getContainerCount() {
        return containerCount;
    }

    /** The tare of one container when the weighing was registered. */
    public int getTareGramsEach() {
        return tareGramsEach;
    }

    public int getGrossGrams() {
        return grossGrams;
    }

    public int getNetGrams() {
        return netGrams;
    }

    /** The price per kg copied when the weighing was registered, or {@code null} if it is missing. */
    public BigDecimal getPricePerKg() {
        return pricePerKg;
    }

    public PriceStatus getPriceStatus() {
        return priceStatus;
    }

    public UUID getCreatedBy() {
        return createdBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getRegisteredAt() {
        return registeredAt;
    }

    public WeighingSource getSource() {
        return source;
    }

    /** The order line the weighing weighs, or {@code null} for a weighing without an order. */
    public UUID getOrderLineId() {
        return orderLineId;
    }

    /** Whether the weighing is deleted and no longer counts. */
    public boolean isDeleted() {
        return deletedAt != null;
    }

    public Instant getDeletedAt() {
        return deletedAt;
    }

    public UUID getDeletedBy() {
        return deletedBy;
    }
}
