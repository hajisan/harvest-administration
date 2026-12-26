package dk.harvestadmin.users;

import dk.harvestadmin.common.ConflictException;

/** Another user already logs in with this e-mail. E-mails are compared without regard to case. */
class EmailAlreadyInUseException extends ConflictException {

    EmailAlreadyInUseException() {
        super("A user with this e-mail already exists");
    }
}
