package dk.harvestadmin.seasons;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

/** A season as every role in the organisation sees it, with its dates in the year asked for. */
public record SeasonResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED) String name,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 week the season starts in.") int fromWeek,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 week the season ends in.") int toWeek,
        @Schema(requiredMode = REQUIRED, description = "Ends in the year after the one it starts in.")
                boolean spansNewYear,
        @Schema(requiredMode = REQUIRED, description = "Year the season starts in. The dates are for this season.")
                int year,
        @Schema(requiredMode = REQUIRED, description = "Monday of the from-week in the year.") LocalDate startsOn,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "Sunday of the to-week, in the following year if the season spans the new year.")
                LocalDate endsOn) {

    static SeasonResponse from(Season season, int year) {
        SeasonPeriod period = season.periodIn(year);
        return new SeasonResponse(
                season.getId(),
                season.getName(),
                season.getFromWeek(),
                season.getToWeek(),
                season.spansNewYear(),
                year,
                period.startsOn(),
                period.endsOn());
    }
}
