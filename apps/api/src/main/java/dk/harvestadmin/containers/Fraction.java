package dk.harvestadmin.containers;

/**
 * An exact fraction, always stored reduced and with a positive denominator, so 3 × ⅓ is exactly 1
 * and two equal fractions are {@code equals}. Used to convert numbers of containers (D9 in
 * docs/design/data-model.md), where a decimal such as 0.333 would leave 0.999.
 *
 * <p>The arithmetic throws {@link ArithmeticException} on overflow rather than giving a wrong
 * number. Numbers of containers stay far from that.
 */
public record Fraction(long numerator, long denominator) implements Comparable<Fraction> {

    public static final Fraction ZERO = new Fraction(0, 1);
    public static final Fraction ONE = new Fraction(1, 1);

    public Fraction {
        if (denominator == 0) {
            throw new IllegalArgumentException("A fraction cannot have 0 as denominator");
        }
        long divisor = gcd(Math.abs(numerator), Math.abs(denominator));
        long sign = denominator < 0 ? -1 : 1;
        numerator = sign * numerator / divisor;
        denominator = sign * denominator / divisor;
    }

    /** A whole number as a fraction. */
    public static Fraction whole(long number) {
        return new Fraction(number, 1);
    }

    public Fraction plus(Fraction other) {
        return new Fraction(
                Math.addExact(
                        Math.multiplyExact(numerator, other.denominator),
                        Math.multiplyExact(other.numerator, denominator)),
                Math.multiplyExact(denominator, other.denominator));
    }

    public Fraction minus(Fraction other) {
        return plus(new Fraction(Math.negateExact(other.numerator), other.denominator));
    }

    public Fraction times(Fraction other) {
        return new Fraction(
                Math.multiplyExact(numerator, other.numerator), Math.multiplyExact(denominator, other.denominator));
    }

    public Fraction times(long number) {
        return times(whole(number));
    }

    /** This divided by a fraction that is not zero. */
    public Fraction dividedBy(Fraction other) {
        return times(new Fraction(other.denominator, other.numerator));
    }

    /** -1, 0 or 1 as the fraction is below, at or above zero. */
    public int signum() {
        return Long.signum(numerator);
    }

    @Override
    public int compareTo(Fraction other) {
        return minus(other).signum();
    }

    @Override
    public String toString() {
        return numerator + "/" + denominator;
    }

    private static long gcd(long a, long b) {
        return b == 0 ? Math.max(a, 1) : gcd(b, a % b);
    }
}
