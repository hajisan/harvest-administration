package dk.harvestadmin.unweighedlines;

/**
 * A line without a weighing that was registered, and whether it was registered before with the same
 * key and is answered again instead of saved twice (US-OF-01).
 */
record RegisteredUnweighedLine(UnweighedLineResponse line, boolean repeated) {}
