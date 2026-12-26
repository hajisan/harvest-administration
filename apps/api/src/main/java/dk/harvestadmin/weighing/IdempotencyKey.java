package dk.harvestadmin.weighing;

/**
 * The key a device makes for each weighing it enters, so the weighing is saved once even when the
 * answer to a save is lost and the gardener saves again (US-OF-01).
 */
public final class IdempotencyKey {

    /** How the key is described in the API contract, the same for both ways of weighing. */
    public static final String DESCRIPTION = "A UUID the device makes for the entry and sends again when it saves"
            + " again. A weighing already registered with the key is answered with 200 instead of a new one.";

    private IdempotencyKey() {}
}
