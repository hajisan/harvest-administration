package dk.harvestadmin.users;

import dk.harvestadmin.common.ConflictException;

/**
 * An administrator tried to deactivate themselves, remove their own {@code ADMIN} role or reset
 * their own password. Refused, so the farm cannot lock itself out of user administration by
 * mistake, and an administrator cannot end their own session halfway through an action.
 */
class OwnAdminAccessException extends ConflictException {

    OwnAdminAccessException(String message) {
        super(message);
    }
}
