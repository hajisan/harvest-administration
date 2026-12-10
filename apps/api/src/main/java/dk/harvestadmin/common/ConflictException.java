package dk.harvestadmin.common;

/**
 * The request is valid, but conflicts with the current state, e.g. a name that is already taken.
 * Answered with 409 and the message as detail.
 */
public class ConflictException extends RuntimeException {

    public ConflictException(String message) {
        super(message);
    }
}
