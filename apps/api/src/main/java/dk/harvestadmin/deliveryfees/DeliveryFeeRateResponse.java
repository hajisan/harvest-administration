package dk.harvestadmin.deliveryfees;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;

/** The delivery fee's amount from a date until the next rate starts. */
public record DeliveryFeeRateResponse(
        @Schema(requiredMode = REQUIRED, description = "The first delivery day the amount is used for.")
                LocalDate validFrom,
        @Schema(requiredMode = REQUIRED, description = "Kroner per delivery.", example = "100.00") BigDecimal amount) {

    static DeliveryFeeRateResponse from(DeliveryFeeRate rate) {
        return new DeliveryFeeRateResponse(rate.getValidFrom(), rate.getAmount());
    }
}
