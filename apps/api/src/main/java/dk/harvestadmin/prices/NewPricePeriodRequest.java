package dk.harvestadmin.prices;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import dk.harvestadmin.common.IsoWeeks;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * A new price period as the administrator saves it after copying the previous one (US-PR-06): the
 * prices that change or would otherwise end, all from Monday of one ISO week.
 */
public record NewPricePeriodRequest(
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 year of the week the period starts in.", example = "2026")
                @NotNull
                @Min(CropPriceRequest.FIRST_YEAR)
                @Max(CropPriceRequest.LAST_YEAR)
                Integer fromYear,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "ISO 8601 week the period starts in, on its Monday. Week 53 only in years that"
                                + " have it.",
                        example = "30")
                @NotNull
                @Min(IsoWeeks.FIRST_WEEK)
                @Max(IsoWeeks.LAST_WEEK)
                Integer fromWeek,
        @Schema(requiredMode = REQUIRED, description = "One price per crop, at least one.")
                @NotNull
                @NotEmpty
                @Size(max = MAX_PRICES)
                List<@Valid @NotNull NewPeriodPrice> prices) {

    /** Far above the number of crops a farm grows, so a request stays small. */
    static final int MAX_PRICES = 1000;
}
