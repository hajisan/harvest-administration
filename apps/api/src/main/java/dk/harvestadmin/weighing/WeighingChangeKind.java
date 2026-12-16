package dk.harvestadmin.weighing;

/** What happened to a weighing in its history (US-VE-02 AC3). */
public enum WeighingChangeKind {
    /** Registered at the scale or imported. Read from the weighing itself, never stored as a revision. */
    REGISTER,
    /** Corrected, or given a price or marked free (US-VE-03). */
    UPDATE,
    /** Deleted: it no longer counts. */
    DELETE,
    /** Restored after a deletion: it counts again. */
    RESTORE
}
