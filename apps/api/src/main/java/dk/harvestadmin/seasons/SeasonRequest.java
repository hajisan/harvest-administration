package dk.harvestadmin.seasons;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import dk.harvestadmin.common.IsoWeeks;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** A season as the administrator enters it, both when creating and when changing it. */
public record SeasonRequest(
        @Schema(requiredMode = REQUIRED, maxLength = Season.MAX_NAME_LENGTH, example = "Winter")
                @NotBlank
                @Size(max = Season.MAX_NAME_LENGTH)
                String name,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 week the season starts in.", example = "49")
                @NotNull
                @Min(IsoWeeks.FIRST_WEEK)
                @Max(IsoWeeks.LAST_WEEK)
                Integer fromWeek,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "ISO 8601 week the season ends in. Lower than fromWeek when the season"
                                + " spans the year boundary. Week 53 means the last week in a year with 52 weeks.",
                        example = "12")
                @NotNull
                @Min(IsoWeeks.FIRST_WEEK)
                @Max(IsoWeeks.LAST_WEEK)
                Integer toWeek) {}
