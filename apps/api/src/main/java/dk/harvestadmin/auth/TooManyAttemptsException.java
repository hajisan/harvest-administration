package dk.harvestadmin.auth;

import java.time.Duration;

/** Too many wrong passwords for this e-mail. Further attempts are refused until the block runs out. */
class TooManyAttemptsException extends RuntimeException {

    private final Duration remaining;

    TooManyAttemptsException(Duration remaining) {
        super("Too many failed attempts. Try again later.");
        this.remaining = remaining;
    }

    Duration remaining() {
        return remaining;
    }
}
