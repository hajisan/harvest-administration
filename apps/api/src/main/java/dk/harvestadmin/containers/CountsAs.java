package dk.harvestadmin.containers;

import dk.harvestadmin.common.InvalidValueException;
import java.util.Objects;
import java.util.UUID;

/**
 * That a container counts as a fraction of another container, e.g. "Half crate" as ½ "Crate"
 * (US-BE-01 AC14, D9 in docs/design/data-model.md). The fraction is exact and may be above 1, e.g.
 * a double crate as 2 "Crate". It is kept reduced: 2/4 is stored as 1/2.
 */
public record CountsAs(UUID containerId, Fraction fraction) {

    static final int MIN_TERM = 1;

    /** Small enough for any container the garden uses, and matches the column's CHECK. */
    static final int MAX_TERM = 99;

    public CountsAs {
        Objects.requireNonNull(containerId, "Counting as another container needs that container");
        Objects.requireNonNull(fraction, "Counting as another container needs a fraction");
    }

    /** From the numerator and denominator the administrator chose, each from 1 to 99. */
    static CountsAs of(UUID containerId, int numerator, int denominator) {
        if (!inRange(numerator) || !inRange(denominator)) {
            throw new InvalidValueException(
                    "Numerator and denominator must each be from " + MIN_TERM + " to " + MAX_TERM);
        }
        return new CountsAs(containerId, new Fraction(numerator, denominator));
    }

    private static boolean inRange(int term) {
        return term >= MIN_TERM && term <= MAX_TERM;
    }
}
