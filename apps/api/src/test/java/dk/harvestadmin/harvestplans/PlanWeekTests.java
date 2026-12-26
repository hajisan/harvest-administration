package dk.harvestadmin.harvestplans;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.time.LocalDate;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

class PlanWeekTests {

    /** Week 31 of 2026 runs from Monday 27 July to Sunday 2 August. */
    private static final PlanWeek WEEK_31 = new PlanWeek(2026, 31);

    /** AC3: a past week is read-only. */
    @Nested
    class ClosedWeek {

        @Test
        void weekIsClosedTheDayAfterItsSunday() {
            assertThat(WEEK_31.isClosedOn(LocalDate.of(2026, 8, 3))).isTrue();
        }

        @Test
        void weekIsOpenOnItsSunday() {
            assertThat(WEEK_31.isClosedOn(LocalDate.of(2026, 8, 2))).isFalse();
        }

        @Test
        void currentWeekIsOpenFromItsMonday() {
            assertThat(WEEK_31.isClosedOn(LocalDate.of(2026, 7, 27))).isFalse();
        }

        @Test
        void futureWeekIsOpen() {
            assertThat(WEEK_31.isClosedOn(LocalDate.of(2026, 7, 1))).isFalse();
        }
    }

    /** AC1: the plan is copied from the week before. */
    @Nested
    class PreviousWeek {

        @Test
        void weekBefore31Is30() {
            assertThat(WEEK_31.previous()).isEqualTo(new PlanWeek(2026, 30));
        }

        @Test
        void weekBeforeWeek1IsTheLastWeekOfTheYearBefore() {
            // 2026 has 53 ISO weeks, 2027 has 52.
            assertThat(new PlanWeek(2027, 1).previous()).isEqualTo(new PlanWeek(2026, 53));
            assertThat(new PlanWeek(2028, 1).previous()).isEqualTo(new PlanWeek(2027, 52));
        }
    }

    @Nested
    class ValidWeek {

        @Test
        void week53IsRejectedInAYearWith52Weeks() {
            assertThatThrownBy(() -> new PlanWeek(2027, 53)).isInstanceOf(InvalidValueException.class);
        }

        @Test
        void week53IsAcceptedInAYearWith53Weeks() {
            assertThat(new PlanWeek(2026, 53).isoWeek()).isEqualTo(53);
        }

        @Test
        void weekOutsideOneTo53IsRejected() {
            assertThatThrownBy(() -> new PlanWeek(2026, 0)).isInstanceOf(InvalidValueException.class);
            assertThatThrownBy(() -> new PlanWeek(2026, 54)).isInstanceOf(InvalidValueException.class);
        }

        @Test
        void yearOutsideTheSupportedRangeIsRejected() {
            assertThatThrownBy(() -> new PlanWeek(1999, 1)).isInstanceOf(InvalidValueException.class);
            assertThatThrownBy(() -> new PlanWeek(2101, 1)).isInstanceOf(InvalidValueException.class);
        }
    }
}
