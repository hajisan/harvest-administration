package dk.harvestadmin.deliveryfees;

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
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The delivery fee (US-PR-07): the amount from a date, which only the administrator reads and
 * changes, and the fee per customer and day, set by the gardener in Vejning and ticked by the
 * administrator on the monthly statement.
 */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "Delivery fees")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class DeliveryFeeController {

    private static final String NOT_ADMIN = "Not an administrator, or the CSRF token is missing.";
    private static final String MAY_NOT_CHANGE = "A kitchen, a gardener on a day other than today or yesterday,"
            + " or the CSRF token is missing.";
    private static final String NOT_FOUND = "No such customer in the organisation.";

    private final DeliveryFeeService service;

    DeliveryFeeController(DeliveryFeeService service) {
        this.service = service;
    }

    @GetMapping("/delivery-fee-rates")
    @Operation(summary = "The delivery fee's amounts, each from a date, in date order")
    @ApiResponse(responseCode = "200", description = "The amounts.")
    @ApiResponse(responseCode = "403", description = "Not an administrator.", content = @Content)
    List<DeliveryFeeRateResponse> rates(@AuthenticationPrincipal AuthenticatedUser admin) {
        return service.rates(admin);
    }

    @PutMapping("/delivery-fee-rates/{validFrom}")
    @Operation(
            summary = "Set the delivery fee's amount from a date",
            description = "Deliveries from the date use it until the next amount starts, also deliveries whose fee"
                    + " was set before. An amount from the same date is replaced. Returns all amounts.")
    @ApiResponse(responseCode = "200", description = "Saved.")
    @ApiResponse(
            responseCode = "400",
            description = "The amount or the date is missing or invalid.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "409",
            description = "Another administrator saved an amount from the same date at the same moment.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    List<DeliveryFeeRateResponse> setRate(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @Parameter(description = "The first delivery day the amount is used for.")
                    @PathVariable
                    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
                    LocalDate validFrom,
            @Valid @RequestBody DeliveryFeeRateRequest request) {
        return service.setRate(admin, validFrom, request.amount());
    }

    @GetMapping("/delivery-fees")
    @Operation(summary = "The customers with the delivery fee set on a day")
    @ApiResponse(responseCode = "200", description = "The fees set on the day.")
    @ApiResponse(
            responseCode = "400",
            description = "The day is missing or invalid.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = "A kitchen.", content = @Content)
    List<DeliveryFeeResponse> setOn(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day) {
        return service.setOn(user, day);
    }

    @PutMapping("/delivery-fees/{customerId}/{day}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(
            summary = "Set the delivery fee for a customer and day",
            description = "From Vejning, the day is the day on the device, today or yesterday. The fee only counts"
                    + " on a day with weighings for the customer. Setting it again changes nothing.")
    @ApiResponse(responseCode = "204", description = "Set.")
    @ApiResponse(responseCode = "403", description = MAY_NOT_CHANGE, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The customer is not invoiced or cannot be charged a delivery fee, or no amount is valid"
                    + " on the day.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    void set(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID customerId,
            @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day) {
        service.set(user, customerId, day);
    }

    @DeleteMapping("/delivery-fees/{customerId}/{day}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(
            summary = "Remove the delivery fee for a customer and day",
            description = "It is kept as removed with who and when. Removing a fee that is not set changes nothing.")
    @ApiResponse(responseCode = "204", description = "Removed.")
    @ApiResponse(responseCode = "403", description = MAY_NOT_CHANGE, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    void remove(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID customerId,
            @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day) {
        service.remove(user, customerId, day);
    }
}
