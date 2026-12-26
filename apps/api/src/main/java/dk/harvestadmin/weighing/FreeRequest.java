package dk.harvestadmin.weighing;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

/** Whether a weighing missing a price is free on purpose. Sending the same value twice changes nothing. */
public record FreeRequest(
        @NotNull @Schema(requiredMode = REQUIRED, description = "True marks the weighing free, false undoes it.")
                Boolean free) {}
