package dk.harvestadmin.seasons;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.IsoWeeks;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

/** Business rules of a season and ISO weeks (US-MD-04), without Spring or a database. */
class SeasonTests {

    private static final UUID ORGANISATION = UUID.randomUUID();

    /** AC1: week 49 to week 12 spans the turn of the year. */
    @Nested
    class AcrossTheNewYear {

        @Test
        void winterFromWeek49ToWeek12SpansTheNewYear() {
            Season winter = new Season(ORGANISATION, " Winter ", 49, 12);

            assertThat(winter.getName()).isEqualTo("Winter");
            assertThat(winter.getFromWeek()).isEqualTo(49);
            assertThat(winter.getToWeek()).isEqualTo(12);
            assertThat(winter.spansNewYear()).isTrue();
        }

        @Test
        void seasonWithinOneYearDoesNotSpanTheNewYear() {
            assertThat(new Season(ORGANISATION, "Summer", 23, 48).spansNewYear()).isFalse();
        }

        @Test
        void seasonOfOneWeekDoesNotSpanTheNewYear() {
            assertThat(new Season(ORGANISATION, "Week 30", 30, 30).spansNewYear()).isFalse();
        }
    }

    /** AC2: a season across the new year belongs to the year it starts in. */
    @Nested
    class YearItBelongsTo {

        @Test
        void seasonAcrossTheNewYearBelongsToTheYearItStartsIn() {
            SeasonPeriod winter2026 = new Season(ORGANISATION, "Winter", 49, 12).periodIn(2026);

            assertThat(winter2026.startsOn()).isEqualTo(LocalDate.of(2026, 11, 30));
            assertThat(winter2026.endsOn()).isEqualTo(LocalDate.of(2027, 3, 28));
        }

        @Test
        void seasonWithinOneYearStartsAndEndsInThatYear() {
            SeasonPeriod spring2027 = new Season(ORGANISATION, "Spring", 13, 22).periodIn(2027);

            assertThat(spring2027.startsOn()).isEqualTo(LocalDate.of(2027, 3, 29));
            assertThat(spring2027.endsOn()).isEqualTo(LocalDate.of(2027, 6, 6));
        }
    }

    /** AC4: weeks follow ISO 8601. */
    @Nested
    class Iso8601 {

        @Test
        void week1Of2027StartsOnMonday4January() {
            // 1 January 2027 is a Friday, so it still belongs to week 53 of 2026.
            assertThat(IsoWeeks.monday(2027, 1)).isEqualTo(LocalDate.of(2027, 1, 4));
        }

        @Test
        void week1Of2026StartsInDecember2025() {
            // 1 January 2026 is a Thursday, so week 1 starts on the Monday before it.
            assertThat(IsoWeeks.monday(2026, 1)).isEqualTo(LocalDate.of(2025, 12, 29));
        }

        @ParameterizedTest(name = "{0} has {1} weeks")
        @CsvSource({"2026, 53", "2027, 52", "2020, 53", "2025, 52"})
        void isoYearHas52Or53Weeks(int year, int weeks) {
            assertThat(IsoWeeks.weeksIn(year)).isEqualTo(weeks);
        }

        @Test
        void week53In2026EndsOnSunday3January2027() {
            assertThat(IsoWeeks.sunday(2026, 53)).isEqualTo(LocalDate.of(2027, 1, 3));
        }

        @Test
        void week53InAYearWith52WeeksMeansTheLastWeek() {
            assertThat(IsoWeeks.monday(2027, 53)).isEqualTo(IsoWeeks.monday(2027, 52));
            assertThat(new Season(ORGANISATION, "Late autumn", 36, 53).periodIn(2027).endsOn())
                    .isEqualTo(LocalDate.of(2028, 1, 2));
        }

        @ParameterizedTest
        @CsvSource({"0, 12", "49, 54", "-1, 12"})
        void weekOutside1To53IsRejected(int fromWeek, int toWeek) {
            assertThatThrownBy(() -> new Season(ORGANISATION, "Winter", fromWeek, toWeek))
                    .isInstanceOf(InvalidValueException.class);
        }
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void missingNameIsRejected(String name) {
        assertThatThrownBy(() -> new Season(ORGANISATION, name, 49, 12)).isInstanceOf(InvalidValueException.class);
    }

    @Test
    void tooLongNameIsRejected() {
        String tooLong = "W".repeat(Season.MAX_NAME_LENGTH + 1);

        assertThatThrownBy(() -> new Season(ORGANISATION, tooLong, 49, 12)).isInstanceOf(InvalidValueException.class);
    }

    @Test
    void changeReplacesNameAndWeeks() {
        Season season = new Season(ORGANISATION, "Winter", 49, 12);

        season.change("Summer", 23, 48);

        assertThat(season.getName()).isEqualTo("Summer");
        assertThat(season.getFromWeek()).isEqualTo(23);
        assertThat(season.getToWeek()).isEqualTo(48);
        assertThat(season.spansNewYear()).isFalse();
    }
}
