package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/** A crop to add to the week's plan, with its status, quantity and note. */
public record AddHarvestPlanItemRequest(
        @Schema(requiredMode = REQUIRED, description = "A crop that is not archived and not on the plan.")
                @NotNull
                UUID cropId,
        @Schema(requiredMode = REQUIRED) @NotNull HarvestPlanItemStatus status,
        @Schema(description = "Number of containers. Sent together with containerId, or neither.", example = "3")
                @Min(1)
                @Max(PlanItemDetails.MAX_CONTAINER_COUNT)
                Integer containerCount,
        @Schema(description = "One of the crop's containers. Sent together with containerCount, or neither.")
                UUID containerId,
        @Schema(description = "A note to the kitchens. Empty or missing means no note.")
                @Size(max = PlanItemDetails.MAX_NOTE_LENGTH)
                String note) {

    PlanItemDetails details() {
        return new PlanItemDetails(status, containerCount, containerId, note);
    }
}
