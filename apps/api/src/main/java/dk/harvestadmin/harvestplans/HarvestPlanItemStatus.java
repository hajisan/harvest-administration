package dk.harvestadmin.harvestplans;

/**
 * A crop's status on the week's harvest plan (docs/design/data-model.md). Kitchens can order
 * {@code NEW}, {@code IN_SEASON} and {@code LAST_TIME}. {@code FINISHED} stays visible on the plan.
 */
public enum HarvestPlanItemStatus {
    /** The crop's first week. */
    NEW,
    IN_SEASON,
    /** The last week the crop can be ordered. */
    LAST_TIME,
    /** Not ready for now. */
    PAUSE,
    /** The season is over. */
    FINISHED;

    /** Whether kitchens can order the crop this week (US-HL-02 AC3, used by orders in US-BE-01). */
    public boolean canBeOrdered() {
        return this == NEW || this == IN_SEASON || this == LAST_TIME;
    }
}
