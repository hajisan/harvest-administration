package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * The 409 problem detail when several crops are added, for the contract only: the answer itself is
 * made by the common exception handler from {@link dk.harvestadmin.common.ConflictException}.
 */
record CropsNotAddedResponse(
        @Schema(requiredMode = REQUIRED) int status,
        @Schema(requiredMode = REQUIRED) String detail,
        @Schema(description = "The crops that cannot be added. Missing when the week is closed.")
                List<RejectedCrop> crops) {

    /** The name of the problem detail's extra field. */
    static final String CROPS = "crops";
}
