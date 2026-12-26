package dk.harvestadmin.harvestplans;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.crops.CropChoice;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** US-HL-07 AC4: why a crop cannot be added to the week's plan. */
class RejectedCropTests {

    private static final UUID SPINACH = UUID.randomUUID();
    private static final UUID KALE = UUID.randomUUID();

    @Test
    void activeCropThatIsNotOnThePlanCanBeAdded() {
        assertThat(RejectedCrop.check(crop(SPINACH, false), Set.of(KALE))).isEmpty();
    }

    @Test
    void cropOnThePlanIsRejected() {
        assertThat(RejectedCrop.check(crop(SPINACH, false), Set.of(SPINACH, KALE)))
                .contains(new RejectedCrop(SPINACH, RejectedCrop.Reason.ON_PLAN));
    }

    @Test
    void archivedCropIsRejected() {
        assertThat(RejectedCrop.check(crop(SPINACH, true), Set.of()))
                .contains(new RejectedCrop(SPINACH, RejectedCrop.Reason.ARCHIVED));
    }

    @Test
    void archivedCropOnThePlanIsRejectedAsOnThePlan() {
        assertThat(RejectedCrop.check(crop(SPINACH, true), Set.of(SPINACH)))
                .contains(new RejectedCrop(SPINACH, RejectedCrop.Reason.ON_PLAN));
    }

    private static CropChoice crop(UUID id, boolean archived) {
        return new CropChoice(id, archived, Set.of());
    }
}
