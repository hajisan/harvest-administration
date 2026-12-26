package dk.harvestadmin;

import java.time.Clock;
import java.time.ZoneId;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The clock that decides what "today" is, e.g. whether a week is closed (US-HL-01). The farm is in
 * Denmark, so a day starts at midnight Danish time, whatever time zone the server runs in.
 */
@Configuration
class ClockConfig {

    static final ZoneId FARM_TIME_ZONE = ZoneId.of("Europe/Copenhagen");

    @Bean
    Clock clock() {
        return Clock.system(FARM_TIME_ZONE);
    }
}
