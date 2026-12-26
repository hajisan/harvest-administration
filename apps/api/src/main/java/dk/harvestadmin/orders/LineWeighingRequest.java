package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import dk.harvestadmin.weighing.IdempotencyKey;
import dk.harvestadmin.weighing.WeighingRequest;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.UUID;

/**
 * A weighing on a harvested order line. The crop, the customer and the day are the line's. The
 * limits are the weighing's own (US-VE-01), checked again when it is registered.
 */
public record LineWeighingRequest(
        @Schema(requiredMode = REQUIRED, description = IdempotencyKey.DESCRIPTION) @NotNull UUID idempotencyKey,
        @Schema(description = "The container on the scale. Missing when weighed without one.") UUID containerId,
        @Schema(description = "Number of containers on the scale. Sent together with containerId, or neither.",
                        example = "2")
                @Min(1)
                @Max(99)
                Integer containerCount,
        @Schema(requiredMode = REQUIRED, description = "What the scale shows, containers included.", example = "4750")
                @NotNull
                @Min(1)
                @Max(100_000)
                Integer grossGrams,
        @Schema(description = WeighingRequest.REGISTERED_AT) Instant registeredAt) {}
