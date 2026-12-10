package dk.harvestadmin.users;

import dk.harvestadmin.common.NotFoundException;

/**
 * No user with this id in the administrator's organisation. Users in other organisations get the
 * same answer, so their existence is not revealed (ADR-0005).
 */
class UserNotFoundException extends NotFoundException {

    UserNotFoundException() {
        super("User");
    }
}
