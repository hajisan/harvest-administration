package dk.harvestadmin.weighing;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.auth.RegisteredByFilter;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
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
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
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
 * only {@code ADMIN} resolves the ones missing a price (US-VE-03). {@code GARDENER} corrects, deletes
 * and restores weighings dated today or yesterday, {@code ADMIN} any weighing, and both read a
 * weighing's history (US-VE-02).
 */
@RestController
@RequestMapping("/api/v1/weighings")
@Tag(name = "Weighings")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class WeighingController {

    private static final String NOT_GARDENER = "Not a gardener, or the CSRF token is missing.";
    private static final String NOT_ADMIN = "Not an administrator, or the CSRF token is missing.";
    private static final String NOT_FOUND = "No such weighing in the organisation.";
    private static final String MAY_NOT_CHANGE = "Not a gardener or an administrator, a gardener changing a weighing"
            + " not dated today or yesterday, or the CSRF token is missing.";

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
    @Operation(
            parameters =
                    @Parameter(
                            in = ParameterIn.HEADER,
                            name = RegisteredByFilter.HEADER,
                            description = RegisteredByFilter.HEADER_DESCRIPTION,
                            schema = @Schema(type = "string", format = "uuid")),
            summary = "Register a weighing",
            description = "The net weight is the gross weight minus the containers' tare and must be above 0 g. The"
                    + " tare and the price per kg valid on the day are copied onto the weighing. Without a valid price"
                    + " the weighing is saved and marked MISSING. Sent again with the same idempotencyKey, the"
                    + " weighing registered with it is answered with 200, as it was saved, and nothing is saved.")
    @ApiResponse(responseCode = "201", description = "Registered.")
    @ApiResponse(responseCode = "200", description = "Registered before with the key. The same weighing.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, the net weight is not above 0 g, or the day is not the day"
                    + " the weighing was made or the day before.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_GARDENER, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such crop, customer or container in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The crop or the customer is archived, or the key belongs to a weighing on an order line.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "412", description = RegisteredByFilter.REFUSED, content = @Content)
    @ApiResponse(
            responseCode = "422",
            description = "The weighing was made more than 14 days ago.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    ResponseEntity<WeighingResponse> register(
            @AuthenticationPrincipal AuthenticatedUser gardener, @Valid @RequestBody WeighingRequest request) {
        RegisteredWeighing registered = service.register(gardener, request.toNewWeighing());
        return ResponseEntity.status(registered.repeated() ? HttpStatus.OK : HttpStatus.CREATED)
                .body(registered.weighing());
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

    @PutMapping("/{id}")
    @Operation(
            parameters =
                    @Parameter(
                            in = ParameterIn.HEADER,
                            name = RegisteredByFilter.HEADER,
                            description = RegisteredByFilter.HEADER_DESCRIPTION,
                            schema = @Schema(type = "string", format = "uuid")),
            summary = "Correct a weighing",
            description = "The values before are kept in the weighing's history with who changed them and when. The"
                    + " day cannot be changed. Keeping the container keeps the tare it was weighed with. A new crop"
                    + " or customer gets the price valid on the weighing's day, else the weighing keeps its price.")
    @ApiResponse(responseCode = "200", description = "Corrected.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, or the net weight is not above 0 g.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = MAY_NOT_CHANGE, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such weighing, crop, customer or container in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The weighing is deleted, a new crop or customer is archived, or the crop or customer of a"
                    + " weighing on an order line or from the spreadsheet would change.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "412", description = RegisteredByFilter.REFUSED, content = @Content)
    WeighingResponse correct(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody WeighingCorrectionRequest request) {
        return WeighingResponse.from(service.correct(user, id, request.toCorrection()));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(
            parameters =
                    @Parameter(
                            in = ParameterIn.HEADER,
                            name = RegisteredByFilter.HEADER,
                            description = RegisteredByFilter.HEADER_DESCRIPTION,
                            schema = @Schema(type = "string", format = "uuid")),
            summary = "Delete a weighing",
            description = "It no longer counts in any total, but is kept as deleted with who and when, and can be"
                    + " restored.")
    @ApiResponse(responseCode = "204", description = "Deleted.")
    @ApiResponse(responseCode = "403", description = MAY_NOT_CHANGE, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The weighing is already deleted.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "412", description = RegisteredByFilter.REFUSED, content = @Content)
    void deleteWeighing(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        service.delete(user, id);
    }

    @PostMapping("/{id}/restore")
    @Operation(summary = "Restore a deleted weighing", description = "It counts again.")
    @ApiResponse(responseCode = "200", description = "Restored.")
    @ApiResponse(responseCode = "403", description = MAY_NOT_CHANGE, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The weighing is not deleted, or its order line is no longer harvested.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    WeighingResponse restoreWeighing(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return WeighingResponse.from(service.restore(user, id));
    }

    @GetMapping("/{id}/history")
    @Operation(
            summary = "A weighing's history",
            description = "Its registration and every correction, new price, deletion and restore, in order, with the"
                    + " name of who made each and when. Also for a deleted weighing.")
    @ApiResponse(
            responseCode = "200",
            description = "The history, the registration first.",
            content = @Content(array = @ArraySchema(schema = @Schema(implementation = WeighingChangeResponse.class))))
    @ApiResponse(responseCode = "403", description = "Not a gardener or an administrator.", content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    List<WeighingChangeResponse> history(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return WeighingChangeResponse.from(service.history(user, id));
    }
}
