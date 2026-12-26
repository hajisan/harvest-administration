package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

/** A harvest plan in a list, without its items. */
public record HarvestPlanSummaryResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 year of the week.") int isoYear,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 week.") int isoWeek) {

    static HarvestPlanSummaryResponse from(HarvestPlan plan) {
        PlanWeek week = plan.getWeek();
        return new HarvestPlanSummaryResponse(plan.getId(), week.isoYear(), week.isoWeek());
    }
}
