package dk.harvestadmin.harvestplans;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/**
 * What the gardener has changed on one crop of the week's plan (US-HL-02). Only that is sent, so
 * values from an old screen never overwrite another gardener's (#175).
 */
@Schema(description = "Only what is changed is sent. At least one field is required.", minProperties = 1)
public record ChangeHarvestPlanItemRequest(
        @Schema(description = "The new status. Missing: not changed.") HarvestPlanItemStatus status,
        @Schema(
                        description = "Number of containers. Sent together with containerId. Both missing: the quantity"
                                + " is not changed.",
                        example = "3")
                @Min(1)
                @Max(PlanItemDetails.MAX_CONTAINER_COUNT)
                Integer containerCount,
        @Schema(
                        description = "One of the crop's containers, or the one the item already has. Sent together with"
                                + " containerCount. Both missing: the quantity is not changed.")
                UUID containerId,
        @Schema(description = "The new note to the kitchens. Empty: the note is removed. Missing: not changed.")
                @Size(max = PlanItemDetails.MAX_NOTE_LENGTH)
                String note) {

    SingleItemChange change() {
        return new SingleItemChange(status, containerCount, containerId, note);
    }
}
