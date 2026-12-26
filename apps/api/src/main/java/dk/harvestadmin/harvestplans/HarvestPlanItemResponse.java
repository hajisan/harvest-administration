package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

/** One crop on the plan. The quantity and the note are left out when the item has none. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record HarvestPlanItemResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED) UUID cropId,
        @Schema(requiredMode = REQUIRED) HarvestPlanItemStatus status,
        @Schema(description = "Number of containers. Missing when the item has no quantity.", example = "3")
                Integer containerCount,
        @Schema(description = "The container of the quantity. Missing when the item has no quantity.")
                UUID containerId,
        @Schema(description = "A note to the kitchens. Missing when there is none.") String note) {

    static HarvestPlanItemResponse from(HarvestPlanItem item) {
        return new HarvestPlanItemResponse(
                item.getId(),
                item.getCropId(),
                item.getStatus(),
                item.getContainerCount(),
                item.getContainerId(),
                item.getNote());
    }
}
