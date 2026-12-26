package dk.harvestadmin.unweighedlines;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.UUID;

/** A line without a weighing as changed. Its day and where it was registered never change. */
public record UnweighedLineChangeRequest(
        @Schema(requiredMode = REQUIRED, description = "An invoiced customer. A new one must not be archived.")
                @NotNull
                UUID customerId,
        @Schema(requiredMode = REQUIRED, description = "1 to 100 characters.", example = "Bucket of flowers")
                String description,
        @Schema(requiredMode = REQUIRED, description = "1 or more.", example = "3") Integer quantity,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "Kroner per piece, 0 or more, at most two decimals.",
                        example = "200.00")
                BigDecimal unitPrice) {

    UnweighedLineValues values() {
        return new UnweighedLineValues(customerId, description, quantity, unitPrice);
    }
}
