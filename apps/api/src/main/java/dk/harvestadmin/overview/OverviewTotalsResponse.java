package dk.harvestadmin.overview;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;

/** What was harvested and sold in a period, per customer and in total. */
public record OverviewTotalsResponse(
        @Schema(requiredMode = REQUIRED) LocalDate from,
        @Schema(requiredMode = REQUIRED) LocalDate to,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "Invoiced customers first, then the ones that are not invoiced, each in"
                                + " alphabetical order. Active customers are always listed, archived ones only with"
                                + " weighings in the period.")
                List<CustomerTotalsResponse> customers,
        @Schema(requiredMode = REQUIRED, description = "All customers together.") TotalsResponse total) {

    static OverviewTotalsResponse from(LocalDate from, LocalDate to, PeriodTotals totals) {
        return new OverviewTotalsResponse(
                from,
                to,
                totals.customers().stream().map(CustomerTotalsResponse::from).toList(),
                TotalsResponse.from(totals.total()));
    }
}
