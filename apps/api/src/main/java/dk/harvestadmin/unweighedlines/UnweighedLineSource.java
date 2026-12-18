package dk.harvestadmin.unweighedlines;

/** Where a line without a weighing was registered, which the monthly statement shows (US-MO-04 AC3). */
public enum UnweighedLineSource {
    /** By a gardener on the day in Vejning. */
    VEJNING,
    /** By the administrator on the monthly statement, e.g. a forgotten line. */
    STATEMENT
}
