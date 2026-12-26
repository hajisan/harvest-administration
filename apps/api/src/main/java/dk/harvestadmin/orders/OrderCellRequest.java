package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

/**
 * All of the kitchen's own lines in one cell, the crop on one day. Own lines that are left out are
 * cancelled, so an empty list cancels the kitchen's order for the day.
 */
public record OrderCellRequest(
        @Schema(description = "The customer to order for. Missing means the kitchen's own; another is rejected.")
                UUID customerId,
        @Schema(requiredMode = REQUIRED) @NotNull @Size(max = 20) List<@Valid @NotNull OrderLineRequest> lines) {}
