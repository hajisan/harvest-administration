package dk.harvestadmin.auth;

/** The current password given when changing password was wrong. */
class WrongCurrentPasswordException extends RuntimeException {

    WrongCurrentPasswordException() {
        super("The current password is wrong");
    }
}
