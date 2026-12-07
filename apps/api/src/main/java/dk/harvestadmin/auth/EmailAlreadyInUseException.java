package dk.harvestadmin.auth;

/** Another user already logs in with this e-mail. E-mails are compared without regard to case. */
class EmailAlreadyInUseException extends RuntimeException {

    EmailAlreadyInUseException() {
        super("A user with this e-mail already exists");
    }
}
