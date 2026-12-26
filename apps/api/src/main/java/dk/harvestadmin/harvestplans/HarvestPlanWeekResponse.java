package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * A week as the Høstliste page shows it: its plan if it has one, whether the week is closed, and
 * whether a new plan would be a copy of the week before. The server decides what is closed, so
 * every device agrees.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record HarvestPlanWeekResponse(
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 year of the week.") int isoYear,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 week.") int isoWeek,
        @Schema(requiredMode = REQUIRED, description = "The week is over: no plan can be created or changed.")
                boolean closed,
        @Schema(requiredMode = REQUIRED, description = "A new plan for the week would copy the week before.")
                boolean previousWeekHasPlan,
        @Schema(description = "The week's plan. Missing when the week has none.") HarvestPlanResponse plan) {

    static HarvestPlanWeekResponse from(HarvestPlanService.WeekOverview overview) {
        return new HarvestPlanWeekResponse(
                overview.week().isoYear(),
                overview.week().isoWeek(),
                overview.closed(),
                overview.previousWeekHasPlan(),
                overview.plan().map(HarvestPlanResponse::from).orElse(null));
    }
}
