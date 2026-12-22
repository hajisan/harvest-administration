package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

/**
 * The 409 problem detail when several crops are changed, for the contract only, as {@link
 * CropsNotAddedResponse}.
 */
record CropsNotChangedResponse(
        @Schema(requiredMode = REQUIRED) int status,
        @Schema(requiredMode = REQUIRED) String detail,
        @Schema(description = "The crops that are no longer on the plan. Missing when the week is closed.")
                List<UUID> removedCropIds) {

    /** The name of the problem detail's extra field. */
    static final String REMOVED_CROP_IDS = "removedCropIds";
}
