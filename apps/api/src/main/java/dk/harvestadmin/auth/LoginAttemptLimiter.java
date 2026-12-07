package dk.harvestadmin.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Limits password guessing (ADR-0006): after {@value #MAX_FAILED_ATTEMPTS} failed logins in a row
 * for the same e-mail, further logins are blocked for {@link #LOCKOUT}, even with the right
 * password.
 *
 * <p>Attempts are counted per e-mail whether or not a user with that e-mail exists, so the block
 * does not reveal which e-mails have accounts. The state is kept in memory, like the sessions
 * (one API instance), and is lost on restart.
 */
public class LoginAttemptLimiter {

    static final int MAX_FAILED_ATTEMPTS = 5;
    static final Duration LOCKOUT = Duration.ofMinutes(5);

    /** Above this many tracked e-mails, entries that no longer matter are removed. */
    private static final int CLEANUP_THRESHOLD = 10_000;

    private record Attempts(int failures, Instant lastFailure, Instant blockedUntil) {}

    private final Map<String, Attempts> attemptsByEmail = new ConcurrentHashMap<>();
    private final Clock clock;

    public LoginAttemptLimiter(Clock clock) {
        this.clock = clock;
    }

    /** How long login for this e-mail is still blocked, or empty if it is not blocked. */
    public Optional<Duration> remainingBlock(String email) {
        Attempts attempts = attemptsByEmail.get(AppUser.normaliseEmail(email));
        if (attempts == null || attempts.blockedUntil() == null) {
            return Optional.empty();
        }
        Duration remaining = Duration.between(clock.instant(), attempts.blockedUntil());
        return remaining.isPositive() ? Optional.of(remaining) : Optional.empty();
    }

    public void recordFailure(String email) {
        Instant now = clock.instant();
        attemptsByEmail.compute(AppUser.normaliseEmail(email), (key, previous) -> {
            // A block that has run out starts a fresh count.
            int failures = previous == null || isExpiredBlock(previous, now) ? 1 : previous.failures() + 1;
            Instant blockedUntil = failures >= MAX_FAILED_ATTEMPTS ? now.plus(LOCKOUT) : null;
            return new Attempts(failures, now, blockedUntil);
        });
        if (attemptsByEmail.size() > CLEANUP_THRESHOLD) {
            removeStaleEntries(now);
        }
    }

    public void recordSuccess(String email) {
        attemptsByEmail.remove(AppUser.normaliseEmail(email));
    }

    private static boolean isExpiredBlock(Attempts attempts, Instant now) {
        return attempts.blockedUntil() != null && !attempts.blockedUntil().isAfter(now);
    }

    /** Failures older than the lockout period are no longer worth remembering. */
    private void removeStaleEntries(Instant now) {
        attemptsByEmail.values().removeIf(attempts -> attempts.lastFailure().plus(LOCKOUT).isBefore(now)
                && (attempts.blockedUntil() == null || !attempts.blockedUntil().isAfter(now)));
    }
}
