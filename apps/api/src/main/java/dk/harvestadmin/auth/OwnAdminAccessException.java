package dk.harvestadmin.auth;

/**
 * An administrator tried to deactivate themselves or remove their own {@code ADMIN} role. Refused,
 * so the farm cannot lock itself out of user administration by mistake.
 */
class OwnAdminAccessException extends RuntimeException {

    OwnAdminAccessException(String message) {
        super(message);
    }
}
