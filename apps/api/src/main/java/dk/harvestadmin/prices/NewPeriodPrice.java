package dk.harvestadmin.prices;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.UUID;

/** One crop's price in a new price period (US-PR-06). */
public record NewPeriodPrice(
        @Schema(requiredMode = REQUIRED) @NotNull UUID cropId,
        @Schema(requiredMode = REQUIRED, description = "Kroner per kg, above 0, at most two decimals.", example = "100.00")
                @NotNull
                @DecimalMin(value = "0", inclusive = false)
                @Digits(integer = CropPrice.MAX_INTEGER_DIGITS, fraction = CropPrice.MAX_DECIMALS)
                BigDecimal pricePerKg) {}
