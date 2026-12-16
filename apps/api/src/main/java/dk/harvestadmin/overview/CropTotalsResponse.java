package dk.harvestadmin.overview;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** What was harvested and sold in a period per crop, per customer and in total (US-OV-02). */
public record CropTotalsResponse(
        @Schema(requiredMode = REQUIRED) LocalDate from,
        @Schema(requiredMode = REQUIRED) LocalDate to,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "Only crops with weighings in the period, archived ones included. Not sorted:"
                                + " the crop's name and category come from the crops.")
                List<CropLineResponse> crops) {

    /** One crop in the period. */
    public record CropLineResponse(
            @Schema(requiredMode = REQUIRED) UUID cropId,
            @Schema(requiredMode = REQUIRED, description = "Only the customers the crop was weighed for.")
                    List<CropCustomerResponse> customers,
            @Schema(requiredMode = REQUIRED, description = "All customers together.") TotalsResponse total) {}

    /** One customer's weighings of the crop. */
    public record CropCustomerResponse(
            @Schema(requiredMode = REQUIRED) UUID customerId, @Schema(requiredMode = REQUIRED) TotalsResponse totals) {}

    static CropTotalsResponse from(LocalDate from, LocalDate to, CropTotals totals) {
        return new CropTotalsResponse(
                from,
                to,
                totals.crops().stream()
                        .map(line -> new CropLineResponse(
                                line.cropId(),
                                line.customers().stream()
                                        .map(cell -> new CropCustomerResponse(
                                                cell.customerId(), TotalsResponse.from(cell.totals())))
                                        .toList(),
                                TotalsResponse.from(line.total())))
                        .toList());
    }
}
