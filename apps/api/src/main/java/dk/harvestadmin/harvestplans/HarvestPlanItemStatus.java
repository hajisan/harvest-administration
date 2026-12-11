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
    FINISHED
}
