package dk.harvestadmin.deliveryfees;

import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Objects;
import java.util.UUID;

/**
 * The delivery fee's amount from a date until the next rate starts (US-PR-07 AC1). A rate is never
 * deleted, so a fee that was set with a rate always has an amount. A mistake is corrected by saving
 * the right amount from the same date.
 */
@Entity
@Table(name = "delivery_fee_rate")
class DeliveryFeeRate extends OrganisationOwnedEntity {

    static final int MAX_INTEGER_DIGITS = 6;
    static final int MAX_DECIMALS = 2;

    @Column(nullable = false, updatable = false)
    private LocalDate validFrom;

    @Column(nullable = false)
    private BigDecimal amount;

    protected DeliveryFeeRate() {
        // For JPA.
    }

    DeliveryFeeRate(UUID organisationId, LocalDate validFrom, BigDecimal amount) {
        super(organisationId);
        this.validFrom = Objects.requireNonNull(validFrom);
        changeAmount(amount);
    }

    /** Replaces the amount, in kroner with at most two decimals. 0 kr. is allowed: no fee for a period. */
    void changeAmount(BigDecimal newAmount) {
        amount = validAmount(newAmount);
    }

    static BigDecimal validAmount(BigDecimal amount) {
        if (amount == null || amount.signum() < 0) {
            throw new InvalidValueException("A delivery fee is 0 kr. or more");
        }
        BigDecimal stripped = amount.stripTrailingZeros();
        if (stripped.scale() > MAX_DECIMALS || stripped.precision() - stripped.scale() > MAX_INTEGER_DIGITS) {
            throw new InvalidValueException("A delivery fee has at most " + MAX_INTEGER_DIGITS
                    + " digits before and " + MAX_DECIMALS + " after the decimal point");
        }
        return amount.setScale(MAX_DECIMALS);
    }

    LocalDate getValidFrom() {
        return validFrom;
    }

    BigDecimal getAmount() {
        return amount;
    }
}
