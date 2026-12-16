package dk.harvestadmin.weighing;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.util.UUID;

/** A weighing's values at one point in its history. The container and the price are left out when it has none. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record WeighingValuesResponse(
        @Schema(requiredMode = REQUIRED) UUID cropId,
        @Schema(requiredMode = REQUIRED) UUID customerId,
        @Schema(description = "The container on the scale. Missing when weighed without one.") UUID containerId,
        @Schema(requiredMode = REQUIRED, example = "3") int containerCount,
        @Schema(requiredMode = REQUIRED, example = "130") int tareGramsEach,
        @Schema(requiredMode = REQUIRED, example = "1390") int grossGrams,
        @Schema(requiredMode = REQUIRED, example = "1000") int netGrams,
        @Schema(description = "Missing when the weighing was missing a price or free.", example = "38.00")
                BigDecimal pricePerKg,
        @Schema(requiredMode = REQUIRED) PriceStatus priceStatus,
        @Schema(requiredMode = REQUIRED, description = "Net weight in kg times the price per kg.", example = "38.00")
                BigDecimal amount) {

    static WeighingValuesResponse from(WeighingValues values) {
        return values == null
                ? null
                : new WeighingValuesResponse(
                        values.cropId(),
                        values.customerId(),
                        values.containerId(),
                        values.containerCount(),
                        values.tareGramsEach(),
                        values.grossGrams(),
                        values.netGrams(),
                        values.pricePerKg(),
                        values.priceStatus(),
                        values.amount());
    }
}
