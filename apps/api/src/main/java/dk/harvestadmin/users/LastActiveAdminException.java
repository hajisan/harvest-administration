package dk.harvestadmin.users;

import dk.harvestadmin.common.ConflictException;

/**
 * The change would leave the organisation without an administrator who can act (#91). Refused,
 * so the farm keeps a way into user administration without the operator's recovery (#85).
 */
class LastActiveAdminException extends ConflictException {

    /** The web app tells this 409 apart from the others by this text. */
    static final String MESSAGE = "The organisation must keep at least one active administrator";

    LastActiveAdminException() {
        super(MESSAGE);
    }
}
