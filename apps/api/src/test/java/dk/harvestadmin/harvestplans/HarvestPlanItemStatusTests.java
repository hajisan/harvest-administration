package dk.harvestadmin.harvestplans;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class HarvestPlanItemStatusTests {

    /** AC3: kitchens can order New, In season and Last time, not Pause or Finished. */
    @Test
    void onlyNewInSeasonAndLastTimeCanBeOrdered() {
        assertThat(HarvestPlanItemStatus.NEW.canBeOrdered()).isTrue();
        assertThat(HarvestPlanItemStatus.IN_SEASON.canBeOrdered()).isTrue();
        assertThat(HarvestPlanItemStatus.LAST_TIME.canBeOrdered()).isTrue();
        assertThat(HarvestPlanItemStatus.PAUSE.canBeOrdered()).isFalse();
        assertThat(HarvestPlanItemStatus.FINISHED.canBeOrdered()).isFalse();
    }
}
