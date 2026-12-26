package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

/** Whether a partly weighed order line is closed. Sending the same value twice changes nothing. */
public record ClosedRequest(
        @NotNull
                @Schema(
                        requiredMode = REQUIRED,
                        description = "True closes the line, so it counts as weighed. False reopens it.")
                Boolean closed) {}
