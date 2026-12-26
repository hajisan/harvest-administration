package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

/** The crops that were changed together, and those that could not use the container (US-HL-04 AC2). */
public record HarvestPlanItemsChangedResponse(
        @Schema(requiredMode = REQUIRED, description = "As they are now, in the order they were sent.")
                List<HarvestPlanItemResponse> changed,
        @Schema(requiredMode = REQUIRED, description = "Crops that cannot use the container and are as before.")
                List<UUID> notChangedCropIds) {

    static HarvestPlanItemsChangedResponse from(HarvestPlanService.ChangedItems result) {
        return new HarvestPlanItemsChangedResponse(
                result.changed().stream().map(HarvestPlanItemResponse::from).toList(), result.notChangedCropIds());
    }
}
