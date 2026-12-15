package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

/** Whether an order line is harvested. Sending the same value twice changes nothing. */
public record HarvestedRequest(
        @NotNull @Schema(requiredMode = REQUIRED, description = "True marks the line harvested, false undoes it.")
                Boolean harvested) {}
