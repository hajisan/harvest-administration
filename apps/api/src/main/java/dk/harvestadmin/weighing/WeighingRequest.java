package dk.harvestadmin.weighing;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.UUID;

/** A weighing registered at the scale. */
public record WeighingRequest(
        @Schema(requiredMode = REQUIRED, description = IdempotencyKey.DESCRIPTION) @NotNull UUID idempotencyKey,
        @Schema(requiredMode = REQUIRED, description = "A crop that is not archived.") @NotNull UUID cropId,
        @Schema(requiredMode = REQUIRED, description = "A customer that is not archived.") @NotNull
                UUID customerId,
        @Schema(description = "The container on the scale. Missing when weighed without one.") UUID containerId,
        @Schema(description = "Number of containers on the scale. Sent together with containerId, or neither.",
                        example = "3")
                @Min(1)
                @Max(Tare.MAX_CONTAINER_COUNT)
                Integer containerCount,
        @Schema(requiredMode = REQUIRED, description = "What the scale shows, containers included.", example = "1390")
                @NotNull
                @Min(1)
                @Max(Weighing.MAX_GROSS_GRAMS)
                Integer grossGrams,
        @Schema(description = "The day on the device, today or yesterday in Danish time. Missing means today.")
                LocalDate weighedOn) {

    NewWeighing toNewWeighing() {
        return new NewWeighing(idempotencyKey, cropId, customerId, containerId, containerCount, grossGrams, weighedOn);
    }
}
