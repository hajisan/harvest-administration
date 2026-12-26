package dk.harvestadmin.overview;

import dk.harvestadmin.auth.AuthenticatedUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The overview for the administrator: kg and kr. per customer (US-OV-01) and per crop (US-OV-02) in a period. */
@RestController
@RequestMapping("/api/v1/overview")
@Tag(name = "Overview")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class OverviewController {

    private final OverviewService service;

    OverviewController(OverviewService service) {
        this.service = service;
    }

    @GetMapping("/totals")
    @Operation(
            summary = "Net weight and amount per customer and in total from one day to another",
            description = "Both days are included, and each weighing counts on its own date, so a week across a"
                    + " month end is split between the months. Each weighing's amount is rounded to øre before"
                    + " the amounts are added up. A weighing missing a price counts in grams, not in kr.")
    @ApiResponse(responseCode = "200", description = "The totals.")
    @ApiResponse(
            responseCode = "400",
            description = "A day is missing or invalid, or the period starts after it ends.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = "Not an administrator.", content = @Content)
    OverviewTotalsResponse totals(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @Parameter(description = "The first day, e.g. 2026-12-01.") @RequestParam LocalDate from,
            @Parameter(description = "The last day, e.g. 2026-12-31.") @RequestParam LocalDate to) {
        return OverviewTotalsResponse.from(from, to, service.totals(admin, from, to));
    }

    @GetMapping("/crops")
    @Operation(
            summary = "Net weight and amount per crop and customer from one day to another",
            description = "Only crops with weighings in the period. A crop with several prices in the period is one"
                    + " line. Counted as the totals per customer, so a customer's crops add up to its total.")
    @ApiResponse(responseCode = "200", description = "The totals per crop.")
    @ApiResponse(
            responseCode = "400",
            description = "A day is missing or invalid, or the period starts after it ends.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = "Not an administrator.", content = @Content)
    CropTotalsResponse crops(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @Parameter(description = "The first day, e.g. 2026-12-01.") @RequestParam LocalDate from,
            @Parameter(description = "The last day, e.g. 2026-12-31.") @RequestParam LocalDate to) {
        return CropTotalsResponse.from(from, to, service.cropTotals(admin, from, to));
    }
}
