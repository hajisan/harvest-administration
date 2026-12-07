package dk.harvestadmin.auth;

/**
 * No user with this id in the administrator's organisation. Users in other organisations get the
 * same answer, so their existence is not revealed (ADR-0005).
 */
class UserNotFoundException extends RuntimeException {

    UserNotFoundException() {
        super("User not found");
    }
}
