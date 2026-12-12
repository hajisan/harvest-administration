package dk.harvestadmin.harvestplans;

import static dk.harvestadmin.harvestplans.HarvestPlanItemStatus.IN_SEASON;
import static dk.harvestadmin.harvestplans.HarvestPlanItemStatus.PAUSE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class PlanItemDetailsTests {

    private static final UUID CRATE = UUID.randomUUID();

    @Test
    void statusIsRequired() {
        assertThatThrownBy(() -> new PlanItemDetails(null, 3, CRATE, null))
                .isInstanceOf(InvalidValueException.class);
    }

    /** AC4: the quantity is number × container, so both or neither. */
    @Test
    void quantityNeedsBothNumberAndContainer() {
        assertThatThrownBy(() -> new PlanItemDetails(IN_SEASON, 3, null, null))
                .isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> new PlanItemDetails(IN_SEASON, null, CRATE, null))
                .isInstanceOf(InvalidValueException.class);
    }

    @Test
    void pausedCropMayHaveNoQuantity() {
        assertThat(new PlanItemDetails(PAUSE, null, null, null).hasQuantity()).isFalse();
    }

    @Test
    void numberOfContainersIsFromOneTo999() {
        assertThatThrownBy(() -> new PlanItemDetails(IN_SEASON, 0, CRATE, null))
                .isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> new PlanItemDetails(IN_SEASON, 1000, CRATE, null))
                .isInstanceOf(InvalidValueException.class);
        assertThat(new PlanItemDetails(IN_SEASON, 999, CRATE, null).containerCount()).isEqualTo(999);
    }

    /** AC6: a blank note is no note, and a note is stored without surrounding spaces. */
    @Test
    void blankNoteIsNoNoteAndNoteIsStripped() {
        assertThat(new PlanItemDetails(IN_SEASON, null, null, "  ").note()).isNull();
        assertThat(new PlanItemDetails(IN_SEASON, null, null, " Small leaves only ").note())
                .isEqualTo("Small leaves only");
    }

    @Test
    void noteHasAtMost500Characters() {
        assertThat(new PlanItemDetails(IN_SEASON, null, null, "a".repeat(500)).note()).hasSize(500);
        assertThatThrownBy(() -> new PlanItemDetails(IN_SEASON, null, null, "a".repeat(501)))
                .isInstanceOf(InvalidValueException.class);
    }
}
