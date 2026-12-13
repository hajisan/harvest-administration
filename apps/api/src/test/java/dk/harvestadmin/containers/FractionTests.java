package dk.harvestadmin.containers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

/** Exact fractions for converting containers (D9 in docs/design/data-model.md). */
class FractionTests {

    @Test
    void isKeptReducedWithAPositiveDenominator() {
        assertThat(new Fraction(2, 4)).isEqualTo(new Fraction(1, 2));
        assertThat(new Fraction(1, -3)).isEqualTo(new Fraction(-1, 3));
        assertThat(new Fraction(0, 7)).isEqualTo(Fraction.ZERO);
        assertThat(new Fraction(6, 3).toString()).isEqualTo("2/1");
    }

    @Test
    void threeThirdsAreExactlyOne() {
        Fraction third = new Fraction(1, 3);

        assertThat(third.times(3)).isEqualTo(Fraction.ONE);
        assertThat(third.plus(third).plus(third)).isEqualTo(Fraction.ONE);
    }

    @Test
    void addsSubtractsMultipliesAndDivides() {
        assertThat(new Fraction(1, 2).plus(new Fraction(1, 3))).isEqualTo(new Fraction(5, 6));
        assertThat(Fraction.whole(4).minus(new Fraction(5, 2))).isEqualTo(new Fraction(3, 2));
        assertThat(new Fraction(2, 3).times(new Fraction(3, 4))).isEqualTo(new Fraction(1, 2));
        assertThat(Fraction.ONE.dividedBy(new Fraction(1, 4))).isEqualTo(Fraction.whole(4));
    }

    @Test
    void comparesByValue() {
        assertThat(new Fraction(1, 3)).isLessThan(new Fraction(1, 2));
        assertThat(Fraction.ONE.minus(new Fraction(4, 3)).signum()).isEqualTo(-1);
        assertThat(new Fraction(2, 4).compareTo(new Fraction(1, 2))).isZero();
    }

    @Test
    void zeroDenominatorIsRejected() {
        assertThatThrownBy(() -> new Fraction(1, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> Fraction.ONE.dividedBy(Fraction.ZERO)).isInstanceOf(IllegalArgumentException.class);
    }
}
