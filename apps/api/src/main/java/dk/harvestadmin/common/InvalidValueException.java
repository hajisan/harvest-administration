package dk.harvestadmin.common;

/**
 * A value breaks a domain rule that bean validation cannot express, e.g. expected weeks that must
 * come in pairs. Answered with 400 and the message as detail.
 *
 * <p>Extends {@link IllegalArgumentException}, which it is, but only this subclass becomes 400.
 * Other {@code IllegalArgumentException}s may come from libraries or programming errors and must
 * not be reported as the client's fault (ADR-0009).
 */
public class InvalidValueException extends IllegalArgumentException {

    public InvalidValueException(String message) {
        super(message);
    }
}
