package dk.harvestadmin.prices;

import dk.harvestadmin.auth.AuthenticatedUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * A customer's own prices per kg, exceptions to the default price (US-PR-03). Gardeners and
 * administrators read them, only {@code ADMIN} creates, changes and deletes them. Kitchens are
 * rejected on every endpoint, so one kitchen never sees another customer's price.
 */
@RestController
@RequestMapping("/api/v1/customer-prices")
@Tag(name = "Customer prices")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class CustomerPriceController {

    private static final String NOT_READER = "A kitchen, or a user without a role yet.";
    private static final String NOT_ADMIN = "Not an administrator, or the CSRF token is missing.";
    private static final String NOT_FOUND = "No such customer price in the organisation.";

    private final CustomerPriceService service;

    CustomerPriceController(CustomerPriceService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "Customer prices in the user's organisation, the oldest first per crop and customer")
    @ApiResponse(responseCode = "403", description = NOT_READER, content = @Content)
    List<CustomerPriceResponse> listCustomerPrices(@AuthenticationPrincipal AuthenticatedUser user) {
        return service.list(user).stream().map(CustomerPriceResponse::from).toList();
    }

    @GetMapping("/{id}")
    @Operation(summary = "One customer price")
    @ApiResponse(responseCode = "403", description = NOT_READER, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CustomerPriceResponse getCustomerPrice(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return CustomerPriceResponse.from(service.get(user, id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            summary = "Give a customer its own price from Monday of an ISO week",
            description = "Without toYear and toWeek the price is valid until the customer's next price for the"
                    + " crop starts. With them it ends on Sunday of that week, and the default price applies"
                    + " again. The customer's price valid on that Monday ends the day before.")
    @ApiResponse(responseCode = "201", description = "Created.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, a week does not exist in its year, only one of toYear"
                    + " and toWeek is given, or the last week is before the first.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such crop or customer in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The customer already has a price for the crop in the period, or the customer is"
                    + " archived.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CustomerPriceResponse createCustomerPrice(
            @AuthenticationPrincipal AuthenticatedUser admin, @Valid @RequestBody CustomerPriceRequest request) {
        return CustomerPriceResponse.from(service.create(admin, request.toNewPrice()));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Correct the price of a customer price period", description = "The period stays the same.")
    @ApiResponse(responseCode = "200", description = "Changed.")
    @ApiResponse(
            responseCode = "400",
            description = "The price is missing or invalid.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CustomerPriceResponse changeCustomerPrice(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @PathVariable UUID id,
            @Valid @RequestBody PriceChangeRequest request) {
        return CustomerPriceResponse.from(service.changePrice(admin, id, request.pricePerKg()));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(
            summary = "Delete a customer price",
            description = "The customer's price before it, if it ended the day before, takes over the deleted"
                    + " period. Otherwise the default price applies.")
    @ApiResponse(responseCode = "204", description = "Deleted.")
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    void deleteCustomerPrice(@AuthenticationPrincipal AuthenticatedUser admin, @PathVariable UUID id) {
        service.delete(admin, id);
    }
}
