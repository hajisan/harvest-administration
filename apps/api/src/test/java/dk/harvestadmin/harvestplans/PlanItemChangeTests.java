package dk.harvestadmin.harvestplans;

import static dk.harvestadmin.harvestplans.HarvestPlanItemStatus.IN_SEASON;
import static dk.harvestadmin.harvestplans.HarvestPlanItemStatus.PAUSE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** US-HL-04: a status or a quantity for several crops, and what it changes on each of them. */
class PlanItemChangeTests {

    private static final UUID CRATE = UUID.randomUUID();
    private static final UUID TUB = UUID.randomUUID();

    private final HarvestPlanItem spinach = HarvestPlanItem.added(
            new HarvestPlan(UUID.randomUUID(), new PlanWeek(2030, 30)),
            UUID.randomUUID(),
            Set.of(CRATE),
            new PlanItemDetails(IN_SEASON, 2, CRATE, "Small leaves"));

    @Test
    void ac1AStatusLeavesTheQuantityAndTheNote() {
        assertThat(spinach.changeIfPossible(new PlanItemChange(PAUSE, null, null), Set.of(CRATE))).isTrue();

        assertThat(spinach.getStatus()).isEqualTo(PAUSE);
        assertThat(spinach.getContainerCount()).isEqualTo(2);
        assertThat(spinach.getContainerId()).isEqualTo(CRATE);
        assertThat(spinach.getNote()).isEqualTo("Small leaves");
    }

    @Test
    void ac2AQuantityLeavesTheStatusAndTheNote() {
        assertThat(spinach.changeIfPossible(new PlanItemChange(null, 5, TUB), Set.of(CRATE, TUB))).isTrue();

        assertThat(spinach.getContainerCount()).isEqualTo(5);
        assertThat(spinach.getContainerId()).isEqualTo(TUB);
        assertThat(spinach.getStatus()).isEqualTo(IN_SEASON);
        assertThat(spinach.getNote()).isEqualTo("Small leaves");
    }

    @Test
    void ac2ACropThatCannotUseTheContainerIsLeftAsItIs() {
        assertThat(spinach.changeIfPossible(new PlanItemChange(null, 5, TUB), Set.of(CRATE))).isFalse();

        assertThat(spinach.getContainerCount()).isEqualTo(2);
        assertThat(spinach.getContainerId()).isEqualTo(CRATE);
    }

    /** As when one crop is changed: the container it already has may stay after it is unlinked. */
    @Test
    void ac2TheContainerTheCropAlreadyHasCanGetANewNumberAfterItIsUnlinked() {
        assertThat(spinach.changeIfPossible(new PlanItemChange(null, 5, CRATE), Set.of(TUB))).isTrue();

        assertThat(spinach.getContainerCount()).isEqualTo(5);
    }

    @Test
    void itIsEitherAStatusOrAQuantity() {
        assertThatThrownBy(() -> new PlanItemChange(null, null, null)).isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> new PlanItemChange(PAUSE, 2, CRATE)).isInstanceOf(InvalidValueException.class);
    }

    @Test
    void aQuantityHasBothANumberInRangeAndAContainer() {
        assertThatThrownBy(() -> new PlanItemChange(null, 2, null)).isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> new PlanItemChange(null, null, CRATE)).isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> new PlanItemChange(null, 0, CRATE)).isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> new PlanItemChange(null, 1000, CRATE)).isInstanceOf(InvalidValueException.class);
    }
}
