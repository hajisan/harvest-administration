package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/** One of the kitchen's own lines in a cell, as number × container with an optional note. */
public record OrderLineRequest(
        @Schema(description = "The line to change. Missing for a new line.") UUID id,
        @Schema(requiredMode = REQUIRED, description = "Number of containers.", example = "2")
                @NotNull
                @Min(1)
                @Max(OrderLine.MAX_CONTAINER_COUNT)
                Integer containerCount,
        @Schema(requiredMode = REQUIRED, description = "One of the crop's containers.") @NotNull UUID containerId,
        @Schema(description = "A note to the gardeners, e.g. about an agreement. Empty or missing for none.")
                @Size(max = OrderLine.MAX_NOTE_LENGTH)
                String note) {

    OrderService.LineInput toInput() {
        return new OrderService.LineInput(id, new Quantity(containerCount, containerId), note);
    }
}
