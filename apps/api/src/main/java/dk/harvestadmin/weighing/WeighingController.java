package dk.harvestadmin.weighing;

import dk.harvestadmin.auth.AuthenticatedUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.ArraySchema;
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
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Weighings registered at the scale (US-VE-01). Only {@code GARDENER} registers and reads them, and
 * only {@code ADMIN} resolves the ones missing a price (US-VE-03).
 */
@RestController
@RequestMapping("/api/v1/weighings")
@Tag(name = "Weighings")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class WeighingController {

    private static final String NOT_GARDENER = "Not a gardener, or the CSRF token is missing.";
    private static final String NOT_ADMIN = "Not an administrator, or the CSRF token is missing.";
    private static final String NOT_FOUND = "No such weighing in the organisation.";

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

    @GetMapping("/missing-price")
    @Operation(
            summary = "Weighings missing a price, grouped by crop",
            description = "Both from the scale and imported from the spreadsheet. The crop with the oldest weighing"
                    + " comes first, and each crop's weighings are the oldest first. A price created for the crop"
                    + " gives it to the weighings on the days it covers.")
    @ApiResponse(
            responseCode = "200",
            description = "The crops with weighings missing a price.",
            content = @Content(array = @ArraySchema(schema = @Schema(implementation = MissingPriceCropResponse.class))))
    @ApiResponse(responseCode = "403", description = "Not an administrator.", content = @Content)
    List<MissingPriceCropResponse> missingPrices(@AuthenticationPrincipal AuthenticatedUser admin) {
        return service.missingPrices(admin).stream().map(MissingPriceCropResponse::from).toList();
    }

    @PutMapping("/{id}/free")
    @Operation(
            summary = "Mark a weighing missing a price free on purpose, or undo the mark",
            description = "A free weighing counts as 0 kr. and is no longer missing a price. Undoing it makes it"
                    + " missing a price again.")
    @ApiResponse(responseCode = "200", description = "Marked, or the mark undone.")
    @ApiResponse(
            responseCode = "400",
            description = "The field is missing.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The weighing has a price.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    WeighingResponse setFree(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @PathVariable UUID id,
            @Valid @RequestBody FreeRequest request) {
        return WeighingResponse.from(service.setFree(admin, id, request.free()));
    }

    @PostMapping("/{id}/valid-price")
    @Operation(
            summary = "Give a weighing missing a price the default price valid on its day",
            description = "For a weighing missing a price on a day the crop has a price, e.g. one imported from a"
                    + " spreadsheet row without a price.")
    @ApiResponse(responseCode = "200", description = "The weighing has the price.")
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The weighing is not missing a price, or the crop has no price on its day.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    WeighingResponse useValidPrice(@AuthenticationPrincipal AuthenticatedUser admin, @PathVariable UUID id) {
        return WeighingResponse.from(service.useValidPrice(admin, id));
    }
}
