package dk.harvestadmin.overview;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

/** One customer's weighings in a period added up. */
public record CustomerTotalsResponse(
        @Schema(requiredMode = REQUIRED) UUID customerId,
        @Schema(requiredMode = REQUIRED) String name,
        @Schema(requiredMode = REQUIRED, description = "Gets a monthly statement. The farm shop does not.")
                boolean invoiced,
        @Schema(requiredMode = REQUIRED) TotalsResponse totals) {

    static CustomerTotalsResponse from(PeriodTotals.CustomerLine line) {
        return new CustomerTotalsResponse(
                line.customer().id(),
                line.customer().name(),
                line.customer().invoiced(),
                TotalsResponse.from(line.totals()));
    }
}
