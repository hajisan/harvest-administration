package dk.harvestadmin.weighing;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/** A correction of a weighing: all its values as they should be. The day cannot be changed. */
public record WeighingCorrectionRequest(
        @Schema(
                        requiredMode = REQUIRED,
                        description = "A new crop must not be archived. Cannot change on a weighing made on an"
                                + " order line or imported from the spreadsheet.")
                @NotNull
                UUID cropId,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "A new customer must not be archived. Cannot change on a weighing made on an"
                                + " order line or imported from the spreadsheet.")
                @NotNull
                UUID customerId,
        @Schema(description = "The container on the scale. Missing when weighed without one.") UUID containerId,
        @Schema(
                        description = "Number of containers on the scale. Sent together with containerId, or"
                                + " neither.",
                        example = "3")
                @Min(1)
                @Max(Tare.MAX_CONTAINER_COUNT)
                Integer containerCount,
        @Schema(requiredMode = REQUIRED, description = "What the scale showed, containers included.", example = "1390")
                @NotNull
                @Min(1)
                Integer grossGrams) {

    WeighingCorrection toCorrection() {
        return new WeighingCorrection(cropId, customerId, containerId, containerCount, grossGrams);
    }
}
