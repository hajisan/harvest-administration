package dk.harvestadmin.unweighedlines;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * A new line without a weighing. The text, quantity and price are checked by the line itself, so
 * each gets its own message (AC7).
 */
public record UnweighedLineRequest(
        @Schema(
                        requiredMode = REQUIRED,
                        description = "A UUID the device makes for the entry and sends again when it saves again. A"
                                + " line already registered with the key is answered with 200 instead of a new one.")
                @NotNull
                UUID idempotencyKey,
        @Schema(requiredMode = REQUIRED, description = "An invoiced customer that is not archived.") @NotNull
                UUID customerId,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "The day on the device. A gardener without the administrator role uses today"
                                + " or yesterday in Danish time.")
                @NotNull
                LocalDate lineDate,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "VEJNING from Vejning, STATEMENT from the monthly statement, which only an"
                                + " administrator uses.")
                @NotNull
                UnweighedLineSource source,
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
