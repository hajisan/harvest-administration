package dk.harvestadmin.orders;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.containers.ContainerConversion;
import dk.harvestadmin.containers.CountsAs;
import dk.harvestadmin.containers.Fraction;
import dk.harvestadmin.orders.WeighingProgress.State;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * How much of a harvested order line is weighed (US-VE-04 AC2): the weighings' containers converted
 * to the ordered container (D9 in docs/design/data-model.md).
 */
class WeighingProgressTests {

    private static final UUID CRATE = UUID.randomUUID();
    private static final UUID HALF_CRATE = UUID.randomUUID();
    private static final UUID BUCKET = UUID.randomUUID();

    /** "Half crate" counts as ½ "Crate". The bucket counts as nothing. */
    private static final ContainerConversion CONVERSION =
            ContainerConversion.ofCountsAs(Map.of(HALF_CRATE, new CountsAs(CRATE, new Fraction(1, 2))));

    private static final Quantity THREE_CRATES = new Quantity(3, CRATE);

    /** AC2. */
    @Test
    void threeCratesOrderedAndTwoWeighedIsPartlyWeighed() {
        WeighingProgress progress =
                WeighingProgress.of(THREE_CRATES, List.of(new Quantity(2, CRATE)), false, CONVERSION);

        assertThat(progress.state()).isEqualTo(State.PARTLY_WEIGHED);
        assertThat(progress.weighed()).isEqualTo(Fraction.whole(2));
    }

    /** AC2: the third crate weighed in two halves. */
    @Test
    void halfCratesCountAsHalfAnOrderedCrate() {
        WeighingProgress progress = WeighingProgress.of(
                THREE_CRATES, List.of(new Quantity(2, CRATE), new Quantity(2, HALF_CRATE)), false, CONVERSION);

        assertThat(progress.state()).isEqualTo(State.WEIGHED);
        assertThat(progress.weighed()).isEqualTo(Fraction.whole(3));
    }

    /** AC2: "Vejet ½ af 3". */
    @Test
    void oneHalfCrateOfThreeCratesIsHalfACrate() {
        WeighingProgress progress =
                WeighingProgress.of(THREE_CRATES, List.of(new Quantity(1, HALF_CRATE)), false, CONVERSION);

        assertThat(progress.state()).isEqualTo(State.PARTLY_WEIGHED);
        assertThat(progress.weighed()).isEqualTo(new Fraction(1, 2));
    }

    /** An order in half crates counts a weighed crate as two. */
    @Test
    void aCrateCountsAsTwoOrderedHalfCrates() {
        WeighingProgress progress = WeighingProgress.of(
                new Quantity(2, HALF_CRATE), List.of(new Quantity(1, CRATE)), false, CONVERSION);

        assertThat(progress.state()).isEqualTo(State.WEIGHED);
        assertThat(progress.weighed()).isEqualTo(Fraction.whole(2));
    }

    /** Decided on the story: such a weighing counts no containers, but something is weighed. */
    @Test
    void aWeighingThatCannotBeConvertedLeavesTheLinePartlyWeighed() {
        WeighingProgress inBucket =
                WeighingProgress.of(THREE_CRATES, List.of(new Quantity(4, BUCKET)), false, CONVERSION);
        WeighingProgress withoutContainer =
                WeighingProgress.of(THREE_CRATES, List.of(new Quantity(0, null)), false, CONVERSION);

        assertThat(inBucket.state()).isEqualTo(State.PARTLY_WEIGHED);
        assertThat(inBucket.weighed()).isEqualTo(Fraction.ZERO);
        assertThat(withoutContainer.state()).isEqualTo(State.PARTLY_WEIGHED);
        assertThat(withoutContainer.weighed()).isEqualTo(Fraction.ZERO);
    }

    /** As in the data model: weighing more than ordered is allowed, and the line is weighed. */
    @Test
    void moreThanOrderedIsWeighed() {
        assertThat(WeighingProgress.of(THREE_CRATES, List.of(new Quantity(4, CRATE)), false, CONVERSION)
                        .state())
                .isEqualTo(State.WEIGHED);
    }

    @Test
    void nothingWeighedIsNotWeighed() {
        WeighingProgress progress = WeighingProgress.of(THREE_CRATES, List.of(), false, CONVERSION);

        assertThat(progress.state()).isEqualTo(State.NOT_WEIGHED);
        assertThat(progress.weighed()).isEqualTo(Fraction.ZERO);
    }

    /** A closed line counts as weighed, though less was weighed than ordered. */
    @Test
    void aClosedPartlyWeighedLineIsWeighed() {
        WeighingProgress progress =
                WeighingProgress.of(THREE_CRATES, List.of(new Quantity(2, CRATE)), true, CONVERSION);

        assertThat(progress.state()).isEqualTo(State.WEIGHED);
        assertThat(progress.weighed()).isEqualTo(Fraction.whole(2));
    }
}
