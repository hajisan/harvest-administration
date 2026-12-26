package dk.harvestadmin.orders;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** Which order lines the gardener can mark harvested (US-DH-01, decided on the story). */
class HarvestWindowTests {

    private static final LocalDate TODAY = LocalDate.of(2030, 7, 31);

    @Test
    void linesForTodayAndYesterdayCanBeMarked() {
        assertThat(HarvestWindow.canMark(TODAY, TODAY)).isTrue();
        assertThat(HarvestWindow.canMark(TODAY.minusDays(1), TODAY)).isTrue();
    }

    @Test
    void linesForTomorrowOrEarlierThanYesterdayCannotBeMarked() {
        assertThat(HarvestWindow.canMark(TODAY.plusDays(1), TODAY)).isFalse();
        assertThat(HarvestWindow.canMark(TODAY.minusDays(2), TODAY)).isFalse();
    }
}
