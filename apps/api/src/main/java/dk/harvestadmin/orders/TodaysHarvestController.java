package dk.harvestadmin.orders;

import dk.harvestadmin.auth.AuthenticatedUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Today's harvest (US-DH-01). Only {@code GARDENER} reads the day's orders and marks them harvested. */
@RestController
@RequestMapping("/api/v1/todays-harvest")
@Tag(name = "Today's harvest")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class TodaysHarvestController {

    private static final String NOT_GARDENER = "Not a gardener, or the CSRF token is missing.";

    private final TodaysHarvestService service;

    TodaysHarvestController(TodaysHarvestService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(
            operationId = "getTodaysHarvest",
            summary = "The kitchens' order lines for a day and whether each is harvested")
    @ApiResponse(responseCode = "200", description = "OK.")
    @ApiResponse(responseCode = "403", description = "Not a gardener.", content = @Content)
    TodaysHarvestResponse onDay(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @Parameter(description = "The day on the device, e.g. 2026-12-08.") @RequestParam LocalDate day) {
        return TodaysHarvestResponse.from(service.onDay(gardener, day));
    }

    @PutMapping("/lines/{lineId}/harvested")
    @Operation(
            operationId = "setHarvested",
            summary = "Mark an order line harvested, or undo the mark",
            description = "The mark stores no quantity: what is weighed is what is invoiced. Only lines for today"
                    + " or yesterday can be marked.")
    @ApiResponse(responseCode = "200", description = "Saved. The line as it is now.")
    @ApiResponse(
            responseCode = "400",
            description = "The field is missing.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_GARDENER, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such order line in the organisation, or it has been cancelled.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The line is not for today or yesterday.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    TodaysHarvestLineResponse setHarvested(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @PathVariable UUID lineId,
            @Valid @RequestBody HarvestedRequest request) {
        return TodaysHarvestLineResponse.from(service.setHarvested(gardener, lineId, request.harvested()));
    }
}
