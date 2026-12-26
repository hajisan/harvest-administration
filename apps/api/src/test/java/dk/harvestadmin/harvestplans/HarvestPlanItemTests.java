package dk.harvestadmin.harvestplans;

import static dk.harvestadmin.harvestplans.HarvestPlanItemStatus.FINISHED;
import static dk.harvestadmin.harvestplans.HarvestPlanItemStatus.IN_SEASON;
import static dk.harvestadmin.harvestplans.HarvestPlanItemStatus.NEW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class HarvestPlanItemTests {

    private static final UUID ORGANISATION = UUID.randomUUID();
    private static final UUID SPINACH = UUID.randomUUID();
    private static final UUID CRATE = UUID.randomUUID();
    private static final UUID HALF_CRATE = UUID.randomUUID();
    private static final UUID TUB = UUID.randomUUID();
    private static final Set<UUID> SPINACH_CONTAINERS = Set.of(CRATE, HALF_CRATE);

    private final HarvestPlan plan = new HarvestPlan(ORGANISATION, new PlanWeek(2030, 30));

    /** AC1 and AC6: status, quantity and note are set together. */
    @Test
    void changeSetsStatusQuantityAndNote() {
        HarvestPlanItem item = spinach(new PlanItemDetails(NEW, 2, CRATE, null));

        item.change(new SingleItemChange(IN_SEASON, 4, HALF_CRATE, "Small leaves"), SPINACH_CONTAINERS);

        assertThat(item.getStatus()).isEqualTo(IN_SEASON);
        assertThat(item.getContainerCount()).isEqualTo(4);
        assertThat(item.getContainerId()).isEqualTo(HALF_CRATE);
        assertThat(item.getNote()).isEqualTo("Small leaves");
    }

    /** AC4: only the containers linked to the crop can be chosen. */
    @Test
    void containerNotLinkedToTheCropIsRejected() {
        assertThatThrownBy(() -> spinach(new PlanItemDetails(NEW, 2, TUB, null)))
                .isInstanceOf(InvalidValueException.class)
                .hasMessage(HarvestPlanItem.CONTAINER_NOT_FOR_CROP);
        HarvestPlanItem item = spinach(new PlanItemDetails(NEW, 2, CRATE, null));
        assertThatThrownBy(() -> item.change(new SingleItemChange(NEW, 2, TUB, null), SPINACH_CONTAINERS))
                .isInstanceOf(InvalidValueException.class);
        assertThat(item.getContainerId()).isEqualTo(CRATE);
    }

    /** A copied item keeps a container that has since been unlinked, until another is chosen. */
    @Test
    void currentContainerMayStayAfterItIsUnlinkedFromTheCrop() {
        HarvestPlanItem item = spinach(new PlanItemDetails(IN_SEASON, 2, CRATE, null));

        item.change(new SingleItemChange(FINISHED, 2, CRATE, null), Set.of(HALF_CRATE));

        assertThat(item.getStatus()).isEqualTo(FINISHED);
        assertThat(item.getContainerId()).isEqualTo(CRATE);
    }

    /** #175: what is not sent is not touched, so another gardener's change to it is kept. */
    @Test
    void aStatusLeavesTheQuantityAndTheNote() {
        HarvestPlanItem item = spinach(new PlanItemDetails(IN_SEASON, 2, CRATE, "Note"));

        item.change(new SingleItemChange(FINISHED, null, null, null), SPINACH_CONTAINERS);

        assertThat(item.getStatus()).isEqualTo(FINISHED);
        assertThat(item.getContainerCount()).isEqualTo(2);
        assertThat(item.getContainerId()).isEqualTo(CRATE);
        assertThat(item.getNote()).isEqualTo("Note");
    }

    @Test
    void aQuantityLeavesTheStatusAndTheNote() {
        HarvestPlanItem item = spinach(new PlanItemDetails(IN_SEASON, 2, CRATE, "Note"));

        item.change(new SingleItemChange(null, 5, HALF_CRATE, null), SPINACH_CONTAINERS);

        assertThat(item.getContainerCount()).isEqualTo(5);
        assertThat(item.getContainerId()).isEqualTo(HALF_CRATE);
        assertThat(item.getStatus()).isEqualTo(IN_SEASON);
        assertThat(item.getNote()).isEqualTo("Note");
    }

    @Test
    void anEmptyNoteRemovesTheNoteAndNothingElse() {
        HarvestPlanItem item = spinach(new PlanItemDetails(IN_SEASON, 2, CRATE, "Note"));

        item.change(new SingleItemChange(null, null, null, ""), SPINACH_CONTAINERS);

        assertThat(item.getNote()).isNull();
        assertThat(item.getStatus()).isEqualTo(IN_SEASON);
        assertThat(item.getContainerCount()).isEqualTo(2);
    }

    /** AC4: a rejected container also leaves the status that was sent with it. */
    @Test
    void aRejectedChangeChangesNothing() {
        HarvestPlanItem item = spinach(new PlanItemDetails(IN_SEASON, 2, CRATE, "Note"));

        assertThatThrownBy(() -> item.change(new SingleItemChange(FINISHED, 5, TUB, ""), SPINACH_CONTAINERS))
                .isInstanceOf(InvalidValueException.class)
                .hasMessage(HarvestPlanItem.CONTAINER_NOT_FOR_CROP);

        assertThat(item.getStatus()).isEqualTo(IN_SEASON);
        assertThat(item.getContainerCount()).isEqualTo(2);
        assertThat(item.getNote()).isEqualTo("Note");
    }

    /** AC7: a removed crop is kept, with who removed it and when (BR-10). */
    @Test
    void removedItemKeepsWhoAndWhen() {
        HarvestPlanItem item = spinach(new PlanItemDetails(IN_SEASON, 2, CRATE, null));
        UUID gardener = UUID.randomUUID();
        Instant at = Instant.parse("2030-07-22T08:00:00Z");

        item.markDeleted(gardener, at);

        assertThat(item.getDeletedBy()).isEqualTo(gardener);
        assertThat(item.getDeletedAt()).isEqualTo(at);
    }

    /** US-HL-01 AC1: a copy has the same crop, status and quantity, but the note was for one week. */
    @Test
    void copyLeavesTheNoteOut() {
        HarvestPlanItem item = spinach(new PlanItemDetails(IN_SEASON, 2, CRATE, "This week only"));

        HarvestPlanItem copy = item.copyTo(new HarvestPlan(ORGANISATION, new PlanWeek(2030, 31)));

        assertThat(copy.getStatus()).isEqualTo(IN_SEASON);
        assertThat(copy.getContainerCount()).isEqualTo(2);
        assertThat(copy.getContainerId()).isEqualTo(CRATE);
        assertThat(copy.getNote()).isNull();
    }

    private HarvestPlanItem spinach(PlanItemDetails details) {
        return HarvestPlanItem.added(plan, SPINACH, SPINACH_CONTAINERS, details);
    }
}
