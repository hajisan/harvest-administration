package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

/**
 * A status or a quantity for several crops on the week's plan (US-HL-04). Only what is changed is
 * sent, so values from an old screen never overwrite another gardener's.
 */
public record ChangeHarvestPlanItemsRequest(
        @Schema(requiredMode = REQUIRED, description = "Crops on the plan, each once.")
                @NotEmpty
                @Size(max = AddHarvestPlanItemsRequest.MAX_ITEMS)
                List<@NotNull UUID> cropIds,
        @Schema(description = "The new status. Sent alone: the quantity is then not changed.")
                HarvestPlanItemStatus status,
        @Schema(
                        description = "Number of containers. Sent together with containerId and without status, which"
                                + " is then not changed.",
                        example = "3")
                @Min(1)
                @Max(PlanItemDetails.MAX_CONTAINER_COUNT)
                Integer containerCount,
        @Schema(description = "The container of the quantity. Crops that cannot use it are not changed.")
                UUID containerId) {

    PlanItemChange change() {
        return new PlanItemChange(status, containerCount, containerId);
    }
}
