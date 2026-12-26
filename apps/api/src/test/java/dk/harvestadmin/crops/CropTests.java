package dk.harvestadmin.crops;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

/** Business rules of a crop, a category and a plant family (US-MD-01), without Spring or a database. */
class CropTests {

    private static final UUID ORGANISATION = UUID.randomUUID();
    private static final UUID CABBAGES = UUID.randomUUID();
    private static final UUID BRASSICACEAE = UUID.randomUUID();
    private static final UUID CRATE = UUID.randomUUID();
    private static final UUID HALF_CRATE = UUID.randomUUID();

    @Test
    void kaleRedRussianKeepsNameVarietyCategoryPlantFamilyAndWeeks() {
        Crop kale = new Crop(ORGANISATION, kale(" Kale ", " Red Russian ", 30, 48));

        assertThat(kale.getName()).isEqualTo("Kale");
        assertThat(kale.getVariety()).isEqualTo("Red Russian");
        assertThat(kale.getCategoryId()).isEqualTo(CABBAGES);
        assertThat(kale.getPlantFamilyId()).isEqualTo(BRASSICACEAE);
        assertThat(kale.getExpectedFromWeek()).isEqualTo(30);
        assertThat(kale.getExpectedToWeek()).isEqualTo(48);
        assertThat(kale.isArchived()).isFalse();
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void missingNameIsRejected(String name) {
        assertThatThrownBy(() -> new Crop(ORGANISATION, kale(name, "Red Russian", 30, 48)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void tooLongNameIsRejected() {
        assertThatThrownBy(() -> new Crop(ORGANISATION, kale("K".repeat(Crop.MAX_NAME_LENGTH + 1), null, 30, 48)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void emptyVarietyIsStoredAsNone(String variety) {
        assertThat(new Crop(ORGANISATION, kale("Kale", variety, 30, 48)).getVariety()).isNull();
    }

    @Test
    void missingCategoryIsRejected() {
        CropDetails withoutCategory = new CropDetails("Kale", null, null, null, null, null, Set.of());

        assertThatThrownBy(() -> new Crop(ORGANISATION, withoutCategory)).isInstanceOf(NullPointerException.class);
    }

    @Test
    void plantFamilyAndExpectedWeeksAreOptional() {
        Crop crop = new Crop(ORGANISATION, new CropDetails("Kale", null, CABBAGES, null, null, null, null));

        assertThat(crop.getPlantFamilyId()).isNull();
        assertThat(crop.getExpectedFromWeek()).isNull();
        assertThat(crop.getExpectedToWeek()).isNull();
        assertThat(crop.getContainerIds()).isEmpty();
    }

    @ParameterizedTest
    @CsvSource(value = {"30, null", "null, 48"}, nullValues = "null")
    void onlyOneExpectedWeekIsRejected(Integer fromWeek, Integer toWeek) {
        assertThatThrownBy(() -> new Crop(ORGANISATION, kale("Kale", null, fromWeek, toWeek)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @CsvSource({"0, 48", "30, 54", "-1, 10", "1, 0"})
    void weekOutsideOneToFiftyThreeIsRejected(int fromWeek, int toWeek) {
        assertThatThrownBy(() -> new Crop(ORGANISATION, kale("Kale", null, fromWeek, toWeek)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void expectedWeeksMaySpanTheYearBoundary() {
        Crop leek = new Crop(ORGANISATION, kale("Leek", null, 49, 12));

        assertThat(leek.getExpectedFromWeek()).isEqualTo(49);
        assertThat(leek.getExpectedToWeek()).isEqualTo(12);
    }

    @Test
    void linkedContainersAreReplacedOnChange() {
        Crop kale = new Crop(ORGANISATION, withContainers(Set.of(CRATE)));

        kale.change(withContainers(Set.of(CRATE, HALF_CRATE)));
        assertThat(kale.getContainerIds()).containsExactlyInAnyOrder(CRATE, HALF_CRATE);

        kale.change(withContainers(Set.of(HALF_CRATE)));
        assertThat(kale.getContainerIds()).containsExactly(HALF_CRATE);
    }

    @Test
    void missingContainerIdIsRejected() {
        Set<UUID> withNull = new HashSet<>();
        withNull.add(null);

        assertThatThrownBy(() -> new Crop(ORGANISATION, withContainers(withNull)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void archivedCropKeepsEverythingAndCanBeRestored() {
        Crop kale = new Crop(ORGANISATION, withContainers(Set.of(CRATE)));

        kale.archive();
        assertThat(kale.isArchived()).isTrue();
        assertThat(kale.getName()).isEqualTo("Kale");
        assertThat(kale.getContainerIds()).containsExactly(CRATE);

        kale.restore();
        assertThat(kale.isArchived()).isFalse();
    }

    @Test
    void categoryAndPlantFamilyAreRenamedWithoutSurroundingSpaces() {
        Category category = new Category(ORGANISATION, " Cabbages ");
        PlantFamily family = new PlantFamily(ORGANISATION, " Brassicaceae ");

        category.rename(" Kål ");
        family.rename("Cruciferae");

        assertThat(category.getName()).isEqualTo("Kål");
        assertThat(family.getName()).isEqualTo("Cruciferae");
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void categoryOrPlantFamilyWithoutNameIsRejected(String name) {
        assertThatThrownBy(() -> new Category(ORGANISATION, name)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new PlantFamily(ORGANISATION, name)).isInstanceOf(IllegalArgumentException.class);
    }

    private static CropDetails kale(String name, String variety, Integer fromWeek, Integer toWeek) {
        return new CropDetails(name, variety, CABBAGES, BRASSICACEAE, fromWeek, toWeek, Set.of());
    }

    private static CropDetails withContainers(Set<UUID> containerIds) {
        return new CropDetails("Kale", "Red Russian", CABBAGES, BRASSICACEAE, 30, 48, containerIds);
    }
}
