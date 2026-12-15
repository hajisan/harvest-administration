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
 */
@Entity
@Table(name = "weighing")
public class Weighing extends OrganisationOwnedEntity {

    /** Heavier than anything weighed in one go at the farm, so a typo such as an extra zero is caught. */
    static final int MAX_GROSS_GRAMS = 100_000;

    static final String NET_NOT_ABOVE_ZERO = "The net weight must be above 0 g";
    static final String NOT_MISSING_PRICE = "The weighing is not missing a price";
    static final String HAS_PRICE = "The weighing has a price";

    private static final BigDecimal GRAMS_PER_KG = BigDecimal.valueOf(1000);

    @Column(name = "crop_id", nullable = false, updatable = false)
    private UUID cropId;

    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;

    @Column(name = "weighed_on", nullable = false, updatable = false)
    private LocalDate weighedOn;

    @Column(name = "container_id", updatable = false)
    private UUID containerId;

    @Column(name = "container_count", nullable = false, updatable = false)
    private int containerCount;

    @Column(name = "tare_grams_each", nullable = false, updatable = false)
    private int tareGramsEach;

    @Column(name = "gross_grams", nullable = false, updatable = false)
    private int grossGrams;

    @Column(name = "net_grams", nullable = false, updatable = false)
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

    @Column(nullable = false, updatable = false)
    @Enumerated(EnumType.STRING)
    private WeighingSource source;

    @Column(name = "order_line_id", updatable = false)
    private UUID orderLineId;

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
        this(organisationId, null, cropId, customerId, weighedOn, tare, grossGrams, pricePerKg, createdBy, createdAt);
    }

    /**
     * A new weighing at the scale against the kitchen's order line it weighs (US-VE-04), or a direct
     * registration when {@code orderLineId} is {@code null}. The crop and the customer are the
     * line's.
     */
    Weighing(
            UUID organisationId,
            UUID orderLineId,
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
        this.orderLineId = orderLineId;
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

    public WeighingSource getSource() {
        return source;
    }

    /** The order line the weighing weighs, or {@code null} for a weighing without an order. */
    public UUID getOrderLineId() {
        return orderLineId;
    }
}
