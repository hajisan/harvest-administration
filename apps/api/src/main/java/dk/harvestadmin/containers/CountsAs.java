package dk.harvestadmin.containers;

import dk.harvestadmin.common.InvalidValueException;
import java.math.BigDecimal;
import java.util.Objects;
import java.util.UUID;

/**
 * That a container counts as a fraction of another container, e.g. "Half crate" as 0.5 "Crate"
 * (US-BE-01 AC14, D9 in docs/design/data-model.md). The fraction may be above 1, e.g. a double
 * crate as 2 "Crate".
 */
public record CountsAs(UUID containerId, BigDecimal fraction) {

    static final int MAX_INTEGER_DIGITS = 2;
    static final int MAX_DECIMALS = 3;

    /** Matches {@code numeric(5, 3)}: the largest fraction the column holds. */
    static final BigDecimal MAX_FRACTION = new BigDecimal("99.999");

    public CountsAs {
        Objects.requireNonNull(containerId, "Counting as another container needs that container");
        if (fraction == null
                || fraction.signum() <= 0
                || fraction.compareTo(MAX_FRACTION) > 0
                || fraction.stripTrailingZeros().scale() > MAX_DECIMALS) {
            throw new InvalidValueException(
                    "The fraction must be above 0 and at most " + MAX_FRACTION + ", with at most "
                            + MAX_DECIMALS + " decimals");
        }
        fraction = plain(fraction);
    }

    /** Without trailing zeros, and 10 as 10 rather than 1E+1, so the JSON number stays plain. */
    static BigDecimal plain(BigDecimal value) {
        BigDecimal stripped = value.stripTrailingZeros();
        return stripped.scale() < 0 ? stripped.setScale(0) : stripped;
    }
}
