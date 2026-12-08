package dk.harvestadmin.auth;

/** The new password is the same as the current one, so a temporary password would stay in use. */
class SamePasswordException extends RuntimeException {

    SamePasswordException() {
        super("The new password must differ from the current one");
    }
}
