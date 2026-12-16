package dk.harvestadmin.prices;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import dk.harvestadmin.common.IsoWeeks;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * A customer price with its period both as dates and as ISO weeks, like {@link CropPriceResponse}.
 * The end is left out when the price is valid until the customer's next price starts.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record CustomerPriceResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED) UUID cropId,
        @Schema(requiredMode = REQUIRED) UUID customerId,
        @Schema(requiredMode = REQUIRED, description = "First day the price is valid.") LocalDate validFrom,
        @Schema(description = "Last day the price is valid. Missing when it is valid until a new price starts.")
                LocalDate validTo,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 year of validFrom's week.") int fromYear,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 week of validFrom.") int fromWeek,
        @Schema(description = "ISO 8601 year of validTo's week.") Integer toYear,
        @Schema(description = "ISO 8601 week of validTo.") Integer toWeek,
        @Schema(requiredMode = REQUIRED, description = "Kroner per kg.", example = "90.00") BigDecimal pricePerKg) {

    static CustomerPriceResponse from(CustomerPrice price) {
        LocalDate to = price.getValidTo();
        return new CustomerPriceResponse(
                price.getId(),
                price.getCropId(),
                price.getCustomerId(),
                price.getValidFrom(),
                to,
                IsoWeeks.yearOf(price.getValidFrom()),
                IsoWeeks.weekOf(price.getValidFrom()),
                to == null ? null : IsoWeeks.yearOf(to),
                to == null ? null : IsoWeeks.weekOf(to),
                price.getPricePerKg());
    }
}
