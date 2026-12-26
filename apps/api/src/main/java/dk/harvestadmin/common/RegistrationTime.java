package dk.harvestadmin.common;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;

/**
 * When a gardener made a registration on the device, which can be before the server receives it,
 * because the device keeps it while there is no connection (US-OF-02).
 *
 * <p>A gardener registers for today and yesterday. The rule is counted from this time and not from
 * when the registration arrives, so one that waited past two midnights keeps its day (AC11), and one
 * that is sent at once follows the same rule as before.
 *
 * @param at the moment on the device, never later than the server's own time
 * @param day the Danish day of that moment
 */
public record RegistrationTime(Instant at, LocalDate day) {

    /** How long a registration can wait on the device. Older ones more likely have a wrong clock. */
    public static final Duration MAX_AGE = Duration.ofDays(14);

    /**
     * The time from the device, or now when it sent none. A device whose clock is ahead gets the
     * server's time, so a clock that is a few minutes fast does not stop the gardener.
     *
     * @throws RegisteredTooLongAgoException if it is more than {@link #MAX_AGE} ago
     */
    public static RegistrationTime of(Instant onDevice, Clock clock) {
        Instant now = Instant.now(clock);
        Instant at = onDevice == null || onDevice.isAfter(now) ? now : onDevice;
        if (at.isBefore(now.minus(MAX_AGE))) {
            throw new RegisteredTooLongAgoException();
        }
        return new RegistrationTime(at, LocalDate.ofInstant(at, clock.getZone()));
    }

    /** Whether the day was today or yesterday when the registration was made. */
    public boolean allows(LocalDate registeredFor) {
        return registeredFor.equals(day) || registeredFor.equals(day.minusDays(1));
    }
}
