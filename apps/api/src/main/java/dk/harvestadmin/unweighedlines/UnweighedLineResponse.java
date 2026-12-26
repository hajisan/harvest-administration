package dk.harvestadmin.unweighedlines;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * A line without a weighing (US-MO-04). Public, because the monthly statement shows the month's
 * lines (ADR-0009).
 */
public record UnweighedLineResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED) UUID customerId,
        @Schema(requiredMode = REQUIRED, description = "The day the line was registered on the device.")
                LocalDate lineDate,
        @Schema(requiredMode = REQUIRED) UnweighedLineSource source,
        @Schema(requiredMode = REQUIRED, example = "Bucket of flowers") String description,
        @Schema(requiredMode = REQUIRED, example = "3") int quantity,
        @Schema(requiredMode = REQUIRED, description = "Kroner per piece.", example = "200.00") BigDecimal unitPrice,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "The quantity times the price per piece, exact in øre.",
                        example = "600.00")
                BigDecimal amount) {

    static UnweighedLineResponse from(UnweighedLine line) {
        return new UnweighedLineResponse(
                line.getId(),
                line.getCustomerId(),
                line.getLineDate(),
                line.getSource(),
                line.getDescription(),
                line.getQuantity(),
                line.getUnitPrice(),
                line.amount());
    }
}
