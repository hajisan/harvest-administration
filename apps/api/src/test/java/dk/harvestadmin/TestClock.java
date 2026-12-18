package dk.harvestadmin;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import org.springframework.context.annotation.Primary;

/**
 * The application's clock in integration tests. It runs like the real clock, in the farm's time
 * zone, unless the test class is annotated with {@link FixedTime}.
 *
 * <p>The clock is one bean that every test class shares, so classes that need different days can
 * use the same Spring context and database (#141). {@link FixedTimeListener} sets it before every
 * test, so a time never carries over to the next class. Tests in one JVM run one at a time, which
 * that relies on.
 */
@Primary
public class TestClock extends Clock {

    private volatile Instant fixed;

    /** Stops the clock at the given time until {@link #runFree()}. */
    void fixAt(Instant instant) {
        this.fixed = instant;
    }

    /** Lets the clock run like the real one again. */
    void runFree() {
        this.fixed = null;
    }

    @Override
    public ZoneId getZone() {
        return ClockConfig.FARM_TIME_ZONE;
    }

    @Override
    public Clock withZone(ZoneId zone) {
        Instant now = fixed;
        return now == null ? Clock.system(zone) : Clock.fixed(now, zone);
    }

    @Override
    public Instant instant() {
        Instant now = fixed;
        return now == null ? Instant.now() : now;
    }
}
