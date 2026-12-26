package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

/** A week's harvest plan with its items. */
public record HarvestPlanResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 year of the week.") int isoYear,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 week.") int isoWeek,
        @Schema(requiredMode = REQUIRED, description = "The week is over, so the plan is read-only.") boolean closed,
        @Schema(requiredMode = REQUIRED) List<HarvestPlanItemResponse> items) {

    static HarvestPlanResponse from(HarvestPlanService.PlanWithItems plan) {
        PlanWeek week = plan.plan().getWeek();
        return new HarvestPlanResponse(
                plan.plan().getId(),
                week.isoYear(),
                week.isoWeek(),
                plan.closed(),
                plan.items().stream().map(HarvestPlanItemResponse::from).toList());
    }
}
