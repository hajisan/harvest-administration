package dk.harvestadmin.weighing;

import dk.harvestadmin.auth.AuthenticatedUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Weighings registered at the scale (US-VE-01). Only {@code GARDENER} registers and reads them. */
@RestController
@RequestMapping("/api/v1/weighings")
@Tag(name = "Weighings")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class WeighingController {

    private static final String NOT_GARDENER = "Not a gardener, or the CSRF token is missing.";

    private final WeighingService service;

    WeighingController(WeighingService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "Weighings in the user's organisation on a day, the newest first")
    @ApiResponse(responseCode = "403", description = "Not a gardener.", content = @Content)
    List<WeighingResponse> onDay(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @Parameter(description = "The day, e.g. 2026-12-08.") @RequestParam LocalDate day) {
        return service.onDay(gardener, day).stream().map(WeighingResponse::from).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            summary = "Register a weighing",
            description = "The net weight is the gross weight minus the containers' tare and must be above 0 g. The"
                    + " tare and the price per kg valid on the day are copied onto the weighing. Without a valid price"
                    + " the weighing is saved and marked MISSING.")
    @ApiResponse(responseCode = "201", description = "Registered.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, the net weight is not above 0 g, or the day is not today"
                    + " or yesterday.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_GARDENER, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such crop, customer or container in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The crop or the customer is archived.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    WeighingResponse register(
            @AuthenticationPrincipal AuthenticatedUser gardener, @Valid @RequestBody WeighingRequest request) {
        return WeighingResponse.from(service.register(gardener, request.toNewWeighing()));
    }
}
