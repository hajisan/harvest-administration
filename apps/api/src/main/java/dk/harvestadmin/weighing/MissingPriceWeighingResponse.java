package dk.harvestadmin.weighing;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

/** One weighing missing a price: who it was for, when, and how much (US-VE-03 AC1). */
public record MissingPriceWeighingResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED) UUID customerId,
        @Schema(requiredMode = REQUIRED) LocalDate weighedOn,
        @Schema(requiredMode = REQUIRED, example = "2350") int netGrams) {}
