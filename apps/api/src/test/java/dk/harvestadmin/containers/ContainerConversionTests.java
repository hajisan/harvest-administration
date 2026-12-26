package dk.harvestadmin.containers;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/** D9 in docs/design/data-model.md: converting numbers of one container to another (US-BE-01). */
class ContainerConversionTests {

    private static final UUID ORGANISATION = UUID.randomUUID();

    private final Container crate = container("Crate", null);
    private final Container halfCrate = container("Half crate", countsAs(crate, 1, 2));
    private final Container quarterCrate = container("Quarter crate", countsAs(crate, 1, 4));
    private final Container thirdCrate = container("Third crate", countsAs(crate, 1, 3));
    private final Container bucket = container("Bucket", null);

    private final ContainerConversion conversion =
            ContainerConversion.of(List.of(crate, halfCrate, quarterCrate, thirdCrate, bucket));

    @Test
    void sameContainerCountsAsOne() {
        assertThat(conversion.factor(crate.getId(), crate.getId())).contains(Fraction.ONE);
    }

    @Test
    void halfCrateCountsAsHalfACrate() {
        assertThat(conversion.factor(halfCrate.getId(), crate.getId())).contains(new Fraction(1, 2));
    }

    @Test
    void crateCountsAsTwoHalfCrates() {
        assertThat(conversion.factor(crate.getId(), halfCrate.getId())).contains(Fraction.whole(2));
    }

    @Test
    void twoContainersThatCountAsTheSameContainerConvertByTheRatioOfTheirFractions() {
        assertThat(conversion.factor(halfCrate.getId(), quarterCrate.getId())).contains(Fraction.whole(2));
        assertThat(conversion.factor(quarterCrate.getId(), halfCrate.getId())).contains(new Fraction(1, 2));
        assertThat(conversion.factor(halfCrate.getId(), thirdCrate.getId())).contains(new Fraction(3, 2));
    }

    @Test
    void containersWithoutACommonContainerCannotBeConverted() {
        assertThat(conversion.factor(bucket.getId(), crate.getId())).isEmpty();
        assertThat(conversion.factor(halfCrate.getId(), bucket.getId())).isEmpty();
    }

    @Test
    void unknownContainerCannotBeConverted() {
        assertThat(conversion.factor(UUID.randomUUID(), crate.getId())).isEmpty();
    }

    /**
     * US-BE-01 AC12: a plan of 4 × "Crate", and the kitchens have ordered 2 × "Crate" and
     * 1 × "Half crate", leaves 1½ "Crate". A line in a container that does not count as the plan's
     * container is not subtracted.
     */
    @Test
    void fourCratesMinusTwoCratesAndAHalfCrateLeavesOneAndAHalfAndABucketIsNotSubtracted() {
        Fraction ordered = conversion.convert(2, crate.getId(), crate.getId()).orElseThrow()
                .plus(conversion.convert(1, halfCrate.getId(), crate.getId()).orElseThrow());

        assertThat(conversion.convert(3, bucket.getId(), crate.getId())).isEmpty();
        assertThat(Fraction.whole(4).minus(ordered)).isEqualTo(new Fraction(3, 2));
    }

    /** The fraction is exact: three thirds of a crate are one crate, not 0.999. */
    @Test
    void threeThirdCratesAreExactlyOneCrateAndLeaveNothingOfAPlanOfOneCrate() {
        Fraction ordered = conversion.convert(3, thirdCrate.getId(), crate.getId()).orElseThrow();

        assertThat(ordered).isEqualTo(Fraction.ONE);
        Fraction left = Fraction.whole(1).minus(ordered);
        assertThat(left).isEqualTo(Fraction.ZERO);
        assertThat(left.signum()).isZero();
    }

    private static CountsAs countsAs(Container container, int numerator, int denominator) {
        return CountsAs.of(container.getId(), numerator, denominator);
    }

    private static Container container(String name, CountsAs countsAs) {
        Container container = new Container(ORGANISATION, name, ContainerIcon.CRATE, 500);
        ReflectionTestUtils.setField(container, "id", UUID.randomUUID());
        container.countAs(countsAs);
        return container;
    }
}
