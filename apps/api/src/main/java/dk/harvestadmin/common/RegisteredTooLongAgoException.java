package dk.harvestadmin.common;

/**
 * A registration waited on the device for longer than {@link RegistrationTime#MAX_AGE}. Answered
 * with 422 by {@link ApiExceptionHandler}, so the device can tell it from a wrong value (400).
 */
public class RegisteredTooLongAgoException extends RuntimeException {

    public RegisteredTooLongAgoException() {
        super("The registration was made more than " + RegistrationTime.MAX_AGE.toDays() + " days ago");
    }
}
