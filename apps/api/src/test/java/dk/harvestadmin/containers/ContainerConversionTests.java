package dk.harvestadmin.containers;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/** D9 in docs/design/data-model.md: converting numbers of one container to another (US-BE-01). */
class ContainerConversionTests {

    private static final UUID ORGANISATION = UUID.randomUUID();

    private final Container crate = container("Crate", null);
    private final Container halfCrate = container("Half crate", new CountsAs(crate.getId(), new BigDecimal("0.5")));
    private final Container quarterCrate =
            container("Quarter crate", new CountsAs(crate.getId(), new BigDecimal("0.25")));
    private final Container bucket = container("Bucket", null);
    private final Container deliTub = container("Deli tub", new CountsAs(bucket.getId(), new BigDecimal("0.333")));

    private final ContainerConversion conversion =
            ContainerConversion.of(List.of(crate, halfCrate, quarterCrate, bucket, deliTub));

    @Test
    void sameContainerCountsAsOne() {
        assertThat(conversion.factor(crate.getId(), crate.getId())).contains(BigDecimal.ONE);
    }

    @Test
    void halfCrateCountsAsHalfACrate() {
        assertThat(conversion.factor(halfCrate.getId(), crate.getId())).hasValueSatisfying(factor ->
                assertThat(factor).isEqualByComparingTo("0.5"));
    }

    @Test
    void crateCountsAsTwoHalfCrates() {
        assertThat(conversion.factor(crate.getId(), halfCrate.getId())).hasValueSatisfying(factor ->
                assertThat(factor).isEqualByComparingTo("2"));
    }

    @Test
    void twoContainersThatCountAsTheSameContainerConvertByTheRatioOfTheirFractions() {
        assertThat(conversion.factor(halfCrate.getId(), quarterCrate.getId())).hasValueSatisfying(factor ->
                assertThat(factor).isEqualByComparingTo("2"));
        assertThat(conversion.factor(quarterCrate.getId(), halfCrate.getId())).hasValueSatisfying(factor ->
                assertThat(factor).isEqualByComparingTo("0.5"));
    }

    @Test
    void containersWithoutACommonContainerCannotBeConverted() {
        assertThat(conversion.factor(bucket.getId(), crate.getId())).isEmpty();
        assertThat(conversion.factor(deliTub.getId(), halfCrate.getId())).isEmpty();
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
        BigDecimal ordered = conversion.convert(2, crate.getId(), crate.getId()).orElseThrow()
                .add(conversion.convert(1, halfCrate.getId(), crate.getId()).orElseThrow());

        assertThat(conversion.convert(3, bucket.getId(), crate.getId())).isEmpty();
        assertThat(BigDecimal.valueOf(4).subtract(ordered)).isEqualByComparingTo("1.5");
    }

    @Test
    void aThirdStoredWithThreeDecimalsIsCloseToOneWhenThreeAreConverted() {
        assertThat(conversion.convert(3, deliTub.getId(), bucket.getId())).hasValueSatisfying(buckets ->
                assertThat(buckets).isEqualByComparingTo("0.999"));
    }

    private static Container container(String name, CountsAs countsAs) {
        Container container = new Container(ORGANISATION, name, ContainerIcon.CRATE, 500);
        ReflectionTestUtils.setField(container, "id", UUID.randomUUID());
        container.countAs(countsAs);
        return container;
    }
}
