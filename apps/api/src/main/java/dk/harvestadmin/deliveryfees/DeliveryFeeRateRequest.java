package dk.harvestadmin.deliveryfees;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

/** The delivery fee's amount as the administrator enters it. */
public record DeliveryFeeRateRequest(
        @Schema(requiredMode = REQUIRED, description = "Kroner per delivery, 0 or more, at most two decimals.",
                        example = "100.00")
                @NotNull
                @DecimalMin("0")
                @Digits(integer = DeliveryFeeRate.MAX_INTEGER_DIGITS, fraction = DeliveryFeeRate.MAX_DECIMALS)
                BigDecimal amount) {}
