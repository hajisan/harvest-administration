package dk.harvestadmin.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class LoginAttemptLimiterTests {

    private final MutableClock clock = new MutableClock(Instant.parse("2026-12-07T08:00:00Z"));
    private final LoginAttemptLimiter limiter = new LoginAttemptLimiter(clock);

    @Test
    void fourFailedAttemptsDoNotBlock() {
        failTimes("grower@example.com", 4);

        assertThat(limiter.remainingBlock("grower@example.com")).isEmpty();
    }

    @Test
    void blocksAfterFiveFailedAttemptsInARow() {
        failTimes("grower@example.com", 5);

        assertThat(limiter.remainingBlock("grower@example.com")).contains(LoginAttemptLimiter.LOCKOUT);
    }

    @Test
    void blockEndsAfterTheLockoutPeriod() {
        failTimes("grower@example.com", 5);

        clock.advance(LoginAttemptLimiter.LOCKOUT.minusSeconds(1));
        assertThat(limiter.remainingBlock("grower@example.com")).contains(Duration.ofSeconds(1));

        clock.advance(Duration.ofSeconds(1));
        assertThat(limiter.remainingBlock("grower@example.com")).isEmpty();
    }

    @Test
    void failuresAfterAnExpiredBlockStartANewCount() {
        failTimes("grower@example.com", 5);
        clock.advance(LoginAttemptLimiter.LOCKOUT);

        limiter.recordFailure("grower@example.com");

        assertThat(limiter.remainingBlock("grower@example.com")).isEmpty();
    }

    @Test
    void successfulLoginResetsTheCount() {
        failTimes("grower@example.com", 4);
        limiter.recordSuccess("grower@example.com");
        failTimes("grower@example.com", 4);

        assertThat(limiter.remainingBlock("grower@example.com")).isEmpty();
    }

    @Test
    void emailIsMatchedRegardlessOfCaseAndSpaces() {
        failTimes(" Grower@Example.com ", 5);

        assertThat(limiter.remainingBlock("grower@example.com")).isPresent();
    }

    @Test
    void blockAppliesOnlyToTheEmailThatFailed() {
        failTimes("grower@example.com", 5);

        assertThat(limiter.remainingBlock("kitchen@example.com")).isEmpty();
    }

    private void failTimes(String email, int times) {
        for (int i = 0; i < times; i++) {
            limiter.recordFailure(email);
        }
    }

    private static final class MutableClock extends Clock {

        private Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
