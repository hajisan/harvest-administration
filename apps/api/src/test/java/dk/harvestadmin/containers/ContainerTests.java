package dk.harvestadmin.containers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.util.ReflectionTestUtils;

/** Business rules of a container (US-MD-03), without Spring or a database. */
class ContainerTests {

    private static final UUID ORGANISATION = UUID.randomUUID();

    @Test
    void containerKeepsNameWithoutSurroundingSpacesIconAndTare() {
        Container crate = new Container(ORGANISATION, "  Crate ", ContainerIcon.CRATE, 1800);

        assertThat(crate.getName()).isEqualTo("Crate");
        assertThat(crate.getIcon()).isEqualTo(ContainerIcon.CRATE);
        assertThat(crate.getTareGrams()).isEqualTo(1800);
        assertThat(crate.isActive()).isTrue();
    }

    @Test
    void halfCrateIsItsOwnContainerWithItsOwnTareButUsesTheLowCrateIcon() {
        Container halfCrate = new Container(ORGANISATION, "Half crate", ContainerIcon.LOW_CRATE, 650);

        assertThat(halfCrate.getIcon()).isEqualTo(ContainerIcon.LOW_CRATE);
        assertThat(halfCrate.getTareGrams()).isEqualTo(650);
    }

    @ParameterizedTest
    @ValueSource(ints = {0, -1, -650})
    void zeroOrNegativeTareIsRejected(int tareGrams) {
        assertThatThrownBy(() -> new Container(ORGANISATION, "Crate", ContainerIcon.CRATE, tareGrams))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void tareAboveTheLimitIsRejected() {
        assertThatThrownBy(() ->
                        new Container(ORGANISATION, "Crate", ContainerIcon.CRATE, Container.MAX_TARE_GRAMS + 1))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void missingNameIsRejected(String name) {
        assertThatThrownBy(() -> new Container(ORGANISATION, name, ContainerIcon.CRATE, 1800))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void missingIconIsRejected() {
        assertThatThrownBy(() -> new Container(ORGANISATION, "Crate", null, 1800))
                .isInstanceOf(NullPointerException.class);
    }

    @Test
    void changeReplacesNameIconAndTare() {
        Container container = new Container(ORGANISATION, "Crate", ContainerIcon.CRATE, 1800);

        container.change("Bread crate ", ContainerIcon.LOW_CRATE, 1200);

        assertThat(container.getName()).isEqualTo("Bread crate");
        assertThat(container.getIcon()).isEqualTo(ContainerIcon.LOW_CRATE);
        assertThat(container.getTareGrams()).isEqualTo(1200);
    }

    @Test
    void invalidChangeIsRejected() {
        Container container = new Container(ORGANISATION, "Crate", ContainerIcon.CRATE, 1800);

        assertThatThrownBy(() -> container.change("Crate", ContainerIcon.CRATE, 0))
                .isInstanceOf(IllegalArgumentException.class);
    }

    /** US-BE-01 AC14: a container can count as a fraction of another container. */
    @Test
    void halfCrateCountsAsHalfACrate() {
        UUID crate = UUID.randomUUID();
        Container halfCrate = new Container(ORGANISATION, "Half crate", ContainerIcon.LOW_CRATE, 650);

        halfCrate.countAs(CountsAs.of(crate, 1, 2));

        assertThat(halfCrate.getCountsAs()).contains(new CountsAs(crate, new Fraction(1, 2)));
    }

    @Test
    void fractionIsStoredReduced() {
        assertThat(CountsAs.of(UUID.randomUUID(), 2, 4).fraction()).isEqualTo(new Fraction(1, 2));
    }

    @Test
    void countingAsNoOtherContainerClearsTheFraction() {
        Container halfCrate = new Container(ORGANISATION, "Half crate", ContainerIcon.LOW_CRATE, 650);
        halfCrate.countAs(CountsAs.of(UUID.randomUUID(), 1, 2));

        halfCrate.countAs(null);

        assertThat(halfCrate.getCountsAs()).isEmpty();
    }

    @Test
    void containerCannotCountAsItself() {
        Container crate = new Container(ORGANISATION, "Crate", ContainerIcon.CRATE, 1800);
        UUID id = UUID.randomUUID();
        ReflectionTestUtils.setField(crate, "id", id);

        assertThatThrownBy(() -> crate.countAs(CountsAs.of(id, 1, 1)))
                .isInstanceOf(InvalidValueException.class);
    }

    @ParameterizedTest
    @CsvSource({"0, 2", "1, 0", "-1, 2", "100, 1", "1, 100"})
    void numeratorOrDenominatorOutsideOneToNinetyNineIsRejected(int numerator, int denominator) {
        assertThatThrownBy(() -> CountsAs.of(UUID.randomUUID(), numerator, denominator))
                .isInstanceOf(InvalidValueException.class);
    }

    @Test
    void doubleCrateCountsAsTwoCrates() {
        assertThat(CountsAs.of(UUID.randomUUID(), 2, 1).fraction()).isEqualTo(Fraction.whole(2));
    }
}
