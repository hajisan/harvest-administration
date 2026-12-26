package dk.harvestadmin.harvestplans;

import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.IsoWeeks;
import java.time.LocalDate;

/**
 * An ISO 8601 week that exists in its year, the week a harvest plan is for. Week 53 in a year with
 * only 52 weeks is rejected: a plan is for real days, unlike a season, which repeats every year.
 */
record PlanWeek(int isoYear, int isoWeek) {

    static final int FIRST_YEAR = 2000;
    static final int LAST_YEAR = 2100;

    PlanWeek {
        if (isoYear < FIRST_YEAR || isoYear > LAST_YEAR) {
            throw new InvalidValueException("A year is from " + FIRST_YEAR + " to " + LAST_YEAR);
        }
        IsoWeeks.validWeek(isoWeek);
        if (isoWeek > IsoWeeks.weeksIn(isoYear)) {
            throw new InvalidValueException(isoYear + " has no week " + isoWeek);
        }
    }

    /** The week before, also across the new year: week 1 of 2027 follows week 53 of 2026. */
    PlanWeek previous() {
        LocalDate dayInPreviousWeek = IsoWeeks.monday(isoYear, isoWeek).minusDays(1);
        return new PlanWeek(IsoWeeks.yearOf(dayInPreviousWeek), IsoWeeks.weekOf(dayInPreviousWeek));
    }

    LocalDate monday() {
        return IsoWeeks.monday(isoYear, isoWeek);
    }

    /**
     * Whether the week is over on the given day: its Sunday has passed. A closed week is read-only,
     * so the plan stays as it was sent to the kitchens (AC3). The current week is still open.
     */
    boolean isClosedOn(LocalDate today) {
        return IsoWeeks.sunday(isoYear, isoWeek).isBefore(today);
    }
}
