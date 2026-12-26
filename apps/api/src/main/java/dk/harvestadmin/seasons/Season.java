package dk.harvestadmin.seasons;

import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.IsoWeeks;
import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;

/**
 * A season the farm defines in ISO weeks, e.g. "Winter" from week 49 to week 12 (US-MD-04,
 * ADR-0005). It is a template that repeats every year: the weeks are stored, and the dates are
 * worked out for a given year with {@link #periodIn(int)}.
 *
 * <p>A to-week lower than the from-week means the season spans the year boundary. Such a season
 * belongs to the year it starts in, so winter 2026 runs from week 49 of 2026 to week 12 of 2027.
 */
@Entity
@Table(name = "season")
public class Season extends OrganisationOwnedEntity {

    static final int MAX_NAME_LENGTH = 40;

    @Column(nullable = false)
    private String name;

    @Column(name = "from_week", nullable = false)
    private int fromWeek;

    @Column(name = "to_week", nullable = false)
    private int toWeek;

    protected Season() {
        // For JPA.
    }

    Season(UUID organisationId, String name, int fromWeek, int toWeek) {
        super(organisationId);
        change(name, fromWeek, toWeek);
    }

    /** Replaces name and weeks. The name is stored without surrounding spaces. */
    void change(String newName, int newFromWeek, int newToWeek) {
        name = validName(newName);
        fromWeek = IsoWeeks.validWeek(newFromWeek);
        toWeek = IsoWeeks.validWeek(newToWeek);
    }

    /** Whether the season ends in the year after the one it starts in. */
    public boolean spansNewYear() {
        return toWeek < fromWeek;
    }

    /**
     * The dates of the season that starts in the given ISO year: from Monday of the from-week to
     * Sunday of the to-week, in the following year if the season spans the year boundary.
     */
    public SeasonPeriod periodIn(int isoYear) {
        int endYear = spansNewYear() ? isoYear + 1 : isoYear;
        return new SeasonPeriod(IsoWeeks.monday(isoYear, fromWeek), IsoWeeks.sunday(endYear, toWeek));
    }

    /** The name as it is stored, or an exception if it is missing or too long. */
    static String validName(String name) {
        String stripped = name == null ? "" : name.strip();
        if (stripped.isEmpty() || stripped.length() > MAX_NAME_LENGTH) {
            throw new InvalidValueException("A season needs a name of 1 to " + MAX_NAME_LENGTH + " characters");
        }
        return stripped;
    }

    public String getName() {
        return name;
    }

    public int getFromWeek() {
        return fromWeek;
    }

    public int getToWeek() {
        return toWeek;
    }
}
