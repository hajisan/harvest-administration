package dk.harvestadmin.common;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.IsoFields;

/**
 * ISO 8601 weeks: a week starts on Monday, and week 1 is the week with the year's first Thursday.
 * An ISO year has 52 or 53 weeks, so week 53 in a year with only 52 means the year's last week.
 */
public final class IsoWeeks {

    public static final int FIRST_WEEK = 1;
    public static final int LAST_WEEK = 53;

    private IsoWeeks() {}

    /** The week, or an exception if it is outside 1 to 53. */
    public static int validWeek(int week) {
        if (week < FIRST_WEEK || week > LAST_WEEK) {
            throw new InvalidValueException("A week is a number from " + FIRST_WEEK + " to " + LAST_WEEK);
        }
        return week;
    }

    /** The number of weeks in the ISO year: 52 or 53. */
    public static int weeksIn(int isoYear) {
        // 28 December is always in the last week of its ISO year.
        return LocalDate.of(isoYear, 12, 28).get(IsoFields.WEEK_OF_WEEK_BASED_YEAR);
    }

    public static LocalDate monday(int isoYear, int week) {
        int existingWeek = Math.min(week, weeksIn(isoYear));
        // 4 January is always in week 1 of its ISO year.
        return LocalDate.of(isoYear, 1, 4)
                .with(IsoFields.WEEK_OF_WEEK_BASED_YEAR, existingWeek)
                .with(DayOfWeek.MONDAY);
    }

    public static LocalDate sunday(int isoYear, int week) {
        return monday(isoYear, week).plusDays(6);
    }

    /** The ISO week the date is in. */
    public static int weekOf(LocalDate date) {
        return date.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR);
    }

    /** The ISO year the date's week belongs to, e.g. 2026 for Friday 1 January 2027. */
    public static int yearOf(LocalDate date) {
        return date.get(IsoFields.WEEK_BASED_YEAR);
    }
}
