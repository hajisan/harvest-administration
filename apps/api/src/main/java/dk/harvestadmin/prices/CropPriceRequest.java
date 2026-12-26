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

/** A new default price as the administrator enters it: from an ISO week, for every customer. */
public record CropPriceRequest(
        @Schema(requiredMode = REQUIRED) @NotNull UUID cropId,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 year of the week the price starts in.", example = "2026")
                @NotNull
                @Min(FIRST_YEAR)
                @Max(LAST_YEAR)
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
        @Schema(requiredMode = REQUIRED, description = "Kroner per kg, above 0, at most two decimals.", example = "100.00")
                @NotNull
                @DecimalMin(value = "0", inclusive = false)
                @Digits(integer = CropPrice.MAX_INTEGER_DIGITS, fraction = CropPrice.MAX_DECIMALS)
                BigDecimal pricePerKg) {

    static final int FIRST_YEAR = 2000;
    static final int LAST_YEAR = 2100;
}
