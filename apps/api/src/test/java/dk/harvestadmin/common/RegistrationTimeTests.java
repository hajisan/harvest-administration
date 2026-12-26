package dk.harvestadmin.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;

/**
 * US-OF-02 AC11: a registration is for today or yesterday, counted from when it was made on the
 * device and not from when the server received it. Now is Wednesday 31 July 2030 at 10 in Denmark.
 */
class RegistrationTimeTests {

    private static final ZoneId DENMARK = ZoneId.of("Europe/Copenhagen");
    private static final Instant NOW = Instant.parse("2030-07-31T08:00:00Z");
    private static final LocalDate TODAY = LocalDate.of(2030, 7, 31);
    private static final Clock CLOCK = Clock.fixed(NOW, DENMARK);

    @Test
    void withoutATimeFromTheDeviceItIsMadeNowAndTodayAndYesterdayAreAllowed() {
        RegistrationTime registered = RegistrationTime.of(null, CLOCK);

        assertThat(registered.at()).isEqualTo(NOW);
        assertThat(registered.day()).isEqualTo(TODAY);
        assertThat(registered.allows(TODAY)).isTrue();
        assertThat(registered.allows(TODAY.minusDays(1))).isTrue();
        assertThat(registered.allows(TODAY.minusDays(2))).isFalse();
        assertThat(registered.allows(TODAY.plusDays(1))).isFalse();
    }

    @Test
    void madePastTwoMidnightsAgoItAllowsTheDayItWasMadeAndTheDayBefore() {
        RegistrationTime registered = RegistrationTime.of(NOW.minus(Duration.ofDays(3)), CLOCK);

        assertThat(registered.allows(TODAY.minusDays(3))).isTrue();
        assertThat(registered.allows(TODAY.minusDays(4))).isTrue();
        assertThat(registered.allows(TODAY.minusDays(5))).isFalse();
        assertThat(registered.allows(TODAY.minusDays(2))).isFalse();
        assertThat(registered.allows(TODAY)).isFalse();
    }

    /** 23.30 in Denmark is still the same day there, although it is 21.30 in UTC. */
    @Test
    void theDayIsTheDanishDay() {
        assertThat(RegistrationTime.of(Instant.parse("2030-07-29T21:30:00Z"), CLOCK).day())
                .isEqualTo(LocalDate.of(2030, 7, 29));
        assertThat(RegistrationTime.of(Instant.parse("2030-07-29T22:30:00Z"), CLOCK).day())
                .isEqualTo(LocalDate.of(2030, 7, 30));
    }

    /** A device whose clock is fast must not be able to register for tomorrow, nor lose its entry. */
    @Test
    void aClockThatIsAheadIsReplacedByTheServersTime() {
        assertThat(RegistrationTime.of(NOW.plus(Duration.ofDays(2)), CLOCK).at()).isEqualTo(NOW);
    }

    @Test
    void fourteenDaysOldIsAcceptedAndOlderIsNot() {
        Instant oldest = NOW.minus(Duration.ofDays(14));

        assertThat(RegistrationTime.of(oldest, CLOCK).at()).isEqualTo(oldest);
        assertThatThrownBy(() -> RegistrationTime.of(oldest.minusSeconds(1), CLOCK))
                .isInstanceOf(RegisteredTooLongAgoException.class);
    }
}
