package dk.harvestadmin.prices;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

/** A corrected price for an existing period. The period itself is changed by deleting and adding. */
public record PriceChangeRequest(
        @Schema(requiredMode = REQUIRED, description = "Kroner per kg, above 0, at most two decimals.", example = "95.50")
                @NotNull
                @DecimalMin(value = "0", inclusive = false)
                @Digits(integer = CropPrice.MAX_INTEGER_DIGITS, fraction = CropPrice.MAX_DECIMALS)
                BigDecimal pricePerKg) {}
