package dk.harvestadmin.orders;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.auth.RegisteredByFilter;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Today's harvest (US-DH-01) and weighing it (US-VE-04). Only {@code GARDENER} reads the day's
 * orders, marks them harvested and weighs them.
 */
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
            description = "The line is not for today or yesterday, or it has weighings and cannot be marked not"
                    + " harvested.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    TodaysHarvestLineResponse setHarvested(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @PathVariable UUID lineId,
            @Valid @RequestBody HarvestedRequest request) {
        return TodaysHarvestLineResponse.from(service.setHarvested(gardener, lineId, request.harvested()));
    }

    @GetMapping("/to-weigh")
    @Operation(
            operationId = "getLinesToWeigh",
            summary = "The day's harvested order lines that are not weighed in full",
            description = "Each line with how much of the ordered container is weighed and the weighings made on"
                    + " it. Lines not harvested, and lines weighed in full or closed, are left out.")
    @ApiResponse(responseCode = "200", description = "OK.")
    @ApiResponse(responseCode = "403", description = "Not a gardener.", content = @Content)
    List<ToWeighLineResponse> toWeigh(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @Parameter(description = "The day on the device, e.g. 2026-12-08.") @RequestParam LocalDate day) {
        return service.toWeigh(gardener, day).stream().map(ToWeighLineResponse::from).toList();
    }

    @PostMapping("/lines/{lineId}/weighings")
    @Operation(
            operationId = "weighLine",
            parameters =
                    @Parameter(
                            in = ParameterIn.HEADER,
                            name = RegisteredByFilter.HEADER,
                            description = RegisteredByFilter.HEADER_DESCRIPTION,
                            schema = @Schema(type = "string", format = "uuid")),
            summary = "Register a weighing on a harvested order line",
            description = "The weighing gets the line's crop, customer and day. The tare and the price per kg valid"
                    + " on the day are copied onto it, as for a weighing without an order. Sent again with the same"
                    + " idempotencyKey, the weighing made on the line with it is answered with 200, also if the line"
                    + " has been closed since, and nothing is saved.")
    @ApiResponse(responseCode = "201", description = "Registered. The weighing and the line as it is now.")
    @ApiResponse(
            responseCode = "200",
            description = "Registered before with the key. The same weighing and the line as it is now.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, or the net weight is not above 0 g.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_GARDENER, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such order line or container in the organisation, or the line has been cancelled.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The line is not harvested, is closed, is weighed in full, or was not for that day or the"
                    + " day before when the weighing was made, or the key belongs to a weighing on another line or without one.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "412", description = RegisteredByFilter.REFUSED, content = @Content)
    @ApiResponse(
            responseCode = "422",
            description = "The weighing was made more than 14 days ago.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    ResponseEntity<LineWeighingResponse> weigh(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @PathVariable UUID lineId,
            @Valid @RequestBody LineWeighingRequest request) {
        TodaysHarvestService.WeighedLine weighed = service.weigh(
                gardener,
                lineId,
                request.idempotencyKey(),
                request.containerId(),
                request.containerCount(),
                request.grossGrams(),
                request.registeredAt());
        return ResponseEntity.status(weighed.repeated() ? HttpStatus.OK : HttpStatus.CREATED)
                .body(LineWeighingResponse.from(weighed));
    }

    @PutMapping("/lines/{lineId}/closed")
    @Operation(
            operationId = "setClosed",
            summary = "Close a partly weighed order line, or reopen it",
            description = "A closed line counts as weighed although less was weighed than ordered, e.g. when less"
                    + " was harvested. Only a line with weighings can be closed.")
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
            description = "The line has no weighings, or it is not for today or yesterday.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    ToWeighLineResponse setClosed(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @PathVariable UUID lineId,
            @Valid @RequestBody ClosedRequest request) {
        return ToWeighLineResponse.from(service.setClosed(gardener, lineId, request.closed()));
    }
}
