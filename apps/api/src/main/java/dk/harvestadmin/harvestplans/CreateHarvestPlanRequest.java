package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import dk.harvestadmin.common.IsoWeeks;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/** The week to create a harvest plan for. */
public record CreateHarvestPlanRequest(
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 year of the week.", example = "2026")
                @NotNull
                @Min(PlanWeek.FIRST_YEAR)
                @Max(PlanWeek.LAST_YEAR)
                Integer isoYear,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "ISO 8601 week. Week 53 only in years that have it.",
                        example = "50")
                @NotNull
                @Min(IsoWeeks.FIRST_WEEK)
                @Max(IsoWeeks.LAST_WEEK)
                Integer isoWeek) {}
