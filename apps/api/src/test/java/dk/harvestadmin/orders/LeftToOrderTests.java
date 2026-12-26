package dk.harvestadmin.orders;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.containers.ContainerConversion;
import dk.harvestadmin.containers.CountsAs;
import dk.harvestadmin.containers.Fraction;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** What is left to order in the week, for both kitchens together (US-BE-01 AC3, AC10 and AC12). */
class LeftToOrderTests {

    private static final UUID CRATE = UUID.randomUUID();
    private static final UUID HALF_CRATE = UUID.randomUUID();
    private static final UUID BUCKET = UUID.randomUUID();

    /** "Half crate" counts as ½ "Crate". The bucket counts as nothing. */
    private static final ContainerConversion CONVERSION =
            ContainerConversion.ofCountsAs(Map.of(HALF_CRATE, new CountsAs(CRATE, new Fraction(1, 2))));

    /** AC12. */
    @Test
    void fourCratesMinusTwoCratesAndAHalfCrateLeavesOneAndAHalfCrates() {
        assertThat(LeftToOrder.of(
                        new Quantity(4, CRATE),
                        List.of(new Quantity(2, CRATE), new Quantity(1, HALF_CRATE)),
                        CONVERSION))
                .contains(new Fraction(3, 2));
    }

    /** AC12: a line in a container that does not count as the plan's container is not subtracted. */
    @Test
    void aLineInAContainerThatCannotBeConvertedIsNotSubtracted() {
        assertThat(LeftToOrder.of(
                        new Quantity(4, CRATE),
                        List.of(new Quantity(2, CRATE), new Quantity(3, BUCKET)),
                        CONVERSION))
                .contains(Fraction.whole(2));
    }

    /** AC10: the lines of both kitchens count, and with nothing ordered the whole plan is left. */
    @Test
    void withNothingOrderedTheWholePlanIsLeft() {
        assertThat(LeftToOrder.of(new Quantity(8, CRATE), List.of(), CONVERSION)).contains(Fraction.whole(8));
    }

    /** AC3: ordering more than the plan gives a number below zero, shown as "over". */
    @Test
    void orderingMoreThanThePlanLeavesLessThanNothing() {
        assertThat(LeftToOrder.of(
                        new Quantity(1, CRATE),
                        List.of(new Quantity(2, CRATE), new Quantity(1, HALF_CRATE)),
                        CONVERSION))
                .contains(new Fraction(-3, 2));
    }

    /** A plan in half crates counts crates as two each. */
    @Test
    void aPlanInHalfCratesCountsACrateAsTwo() {
        assertThat(LeftToOrder.of(new Quantity(5, HALF_CRATE), List.of(new Quantity(2, CRATE)), CONVERSION))
                .contains(Fraction.whole(1));
    }

    @Test
    void aPlanWithoutAQuantityHasNothingToCountDownFrom() {
        assertThat(LeftToOrder.of(null, List.of(new Quantity(2, CRATE)), CONVERSION)).isEmpty();
    }
}
