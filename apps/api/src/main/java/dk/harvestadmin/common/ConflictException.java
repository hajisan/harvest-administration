package dk.harvestadmin.common;

import java.util.Map;

/**
 * The request is valid, but conflicts with the current state, e.g. a name that is already taken.
 * Answered with 409 and the message as detail.
 */
public class ConflictException extends RuntimeException {

    private final transient Map<String, Object> properties;

    public ConflictException(String message) {
        this(message, Map.of());
    }

    /**
     * @param properties extra fields of the problem detail, for a client that must know what the
     *     conflict is about, e.g. which crops of a list could not be added
     */
    public ConflictException(String message, Map<String, Object> properties) {
        super(message);
        this.properties = Map.copyOf(properties);
    }

    Map<String, Object> properties() {
        return properties;
    }
}
