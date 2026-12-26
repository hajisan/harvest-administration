package dk.harvestadmin.unweighedlines;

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
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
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
 * Lines without a weighing (US-MO-04): things the customer is invoiced for that are not weighed,
 * registered by the gardener in Vejning and by the administrator on the monthly statement.
 */
@RestController
@RequestMapping("/api/v1/unweighed-lines")
@Tag(name = "Lines without a weighing")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class UnweighedLineController {

    private static final String MAY_NOT_CHANGE = "A kitchen, a gardener with a line on a day other than today or"
            + " yesterday or from the monthly statement, or the CSRF token is missing.";
    private static final String INVALID = "A field is missing or invalid: a text of 1 to 100 characters, a quantity"
            + " of 1 or more and a price per piece of 0 or more are needed.";
    private static final String NOT_CHOOSABLE = "The customer is not invoiced or is archived.";

    private final UnweighedLineService service;

    UnweighedLineController(UnweighedLineService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "The lines registered in Vejning on a day, in the order they were registered")
    @ApiResponse(responseCode = "200", description = "The lines.")
    @ApiResponse(
            responseCode = "400",
            description = "The day is missing or invalid.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = "A kitchen.", content = @Content)
    List<UnweighedLineResponse> linesRegisteredInVejningOn(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Parameter(description = "The day, e.g. 2026-12-08.")
                    @RequestParam
                    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
                    LocalDate day) {
        return service.registeredInVejningOn(user, day);
    }

    @PostMapping
    @Operation(
            summary = "Register a line without a weighing",
            description = "It counts in the monthly statement's kr. for the month of its day, by quantity times price"
                    + " per piece, and never in its kg. Sent again with the same idempotencyKey, the line registered"
                    + " with it is answered with 200, as it was saved, and nothing is saved.")
    @ApiResponse(responseCode = "201", description = "Registered.")
    @ApiResponse(responseCode = "200", description = "Registered before with the key. The same line.")
    @ApiResponse(
            responseCode = "400",
            description = INVALID,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = MAY_NOT_CHANGE, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such customer in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = NOT_CHOOSABLE + " Or the key belongs to a line for another customer.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    ResponseEntity<UnweighedLineResponse> registerLine(
            @AuthenticationPrincipal AuthenticatedUser user, @Valid @RequestBody UnweighedLineRequest request) {
        RegisteredUnweighedLine registered = service.register(
                user, request.idempotencyKey(), request.source(), request.lineDate(), request.values());
        return ResponseEntity.status(registered.repeated() ? HttpStatus.OK : HttpStatus.CREATED)
                .body(registered.line());
    }

    @PutMapping("/{id}")
    @Operation(
            summary = "Change a line without a weighing",
            description = "The customer, the text, the quantity and the price per piece. The day never changes.")
    @ApiResponse(responseCode = "200", description = "Changed.")
    @ApiResponse(
            responseCode = "400",
            description = INVALID,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = MAY_NOT_CHANGE, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such line or customer in the organisation, or the line is removed.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = NOT_CHOOSABLE,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    UnweighedLineResponse changeLine(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody UnweighedLineChangeRequest request) {
        return service.change(user, id, request.values());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(
            summary = "Remove a line without a weighing",
            description = "It no longer counts, and is kept as removed with who and when.")
    @ApiResponse(responseCode = "204", description = "Removed.")
    @ApiResponse(responseCode = "403", description = MAY_NOT_CHANGE, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such line in the organisation, or it is removed.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    void removeLine(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        service.remove(user, id);
    }
}
