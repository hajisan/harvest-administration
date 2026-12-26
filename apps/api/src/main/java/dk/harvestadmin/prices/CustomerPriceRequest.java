package dk.harvestadmin.prices;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import dk.harvestadmin.common.IsoWeeks;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.UUID;

/**
 * A new customer price as the administrator enters it: from an ISO week, optionally to an ISO week,
 * for one customer.
 */
public record CustomerPriceRequest(
        @Schema(requiredMode = REQUIRED) @NotNull UUID cropId,
        @Schema(requiredMode = REQUIRED) @NotNull UUID customerId,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 year of the week the price starts in.", example = "2026")
                @NotNull
                @Min(CropPriceRequest.FIRST_YEAR)
                @Max(CropPriceRequest.LAST_YEAR)
                Integer fromYear,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "ISO 8601 week the price starts in, on its Monday. Week 53 only in years that"
                                + " have it.",
                        example = "20")
                @NotNull
                @Min(IsoWeeks.FIRST_WEEK)
                @Max(IsoWeeks.LAST_WEEK)
                Integer fromWeek,
        @Schema(
                        description = "ISO 8601 year of the last week. Give it with toWeek, or leave both out to keep"
                                + " the price until the customer's next price starts.",
                        example = "2026")
                @Min(CropPriceRequest.FIRST_YEAR)
                @Max(CropPriceRequest.LAST_YEAR)
                Integer toYear,
        @Schema(
                        description = "The last ISO 8601 week, up to and including its Sunday. After it the default"
                                + " price applies.",
                        example = "30")
                @Min(IsoWeeks.FIRST_WEEK)
                @Max(IsoWeeks.LAST_WEEK)
                Integer toWeek,
        @Schema(requiredMode = REQUIRED, description = "Kroner per kg, above 0, at most two decimals.", example = "90.00")
                @NotNull
                @DecimalMin(value = "0", inclusive = false)
                @Digits(integer = PricePeriod.MAX_INTEGER_DIGITS, fraction = PricePeriod.MAX_DECIMALS)
                BigDecimal pricePerKg) {

    CustomerPriceService.NewCustomerPrice toNewPrice() {
        return new CustomerPriceService.NewCustomerPrice(
                cropId, customerId, fromYear, fromWeek, toYear, toWeek, pricePerKg);
    }
}
