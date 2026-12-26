package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import dk.harvestadmin.crops.CropChoice;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** A crop that cannot be added to the week's plan, and why (US-HL-07 AC4). */
public record RejectedCrop(
        @Schema(requiredMode = REQUIRED) UUID cropId, @Schema(requiredMode = REQUIRED) Reason reason) {

    public enum Reason {
        ON_PLAN,
        ARCHIVED
    }

    /**
     * Empty when the crop can be added. A crop that is both on the plan and archived is on the plan:
     * that is what the gardener sees on the list.
     */
    static Optional<RejectedCrop> check(CropChoice crop, Set<UUID> cropsOnPlan) {
        if (cropsOnPlan.contains(crop.id())) {
            return Optional.of(new RejectedCrop(crop.id(), Reason.ON_PLAN));
        }
        if (crop.archived()) {
            return Optional.of(new RejectedCrop(crop.id(), Reason.ARCHIVED));
        }
        return Optional.empty();
    }
}
