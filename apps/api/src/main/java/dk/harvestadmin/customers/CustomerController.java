package dk.harvestadmin.customers;

import dk.harvestadmin.auth.AuthenticatedUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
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
 * Customers (US-MD-02). Every role reads them, only {@code ADMIN} creates, changes and archives
 * them. There is no delete: a customer the garden no longer delivers to is archived and keeps its
 * history.
 */
@RestController
@RequestMapping("/api/v1/customers")
@Tag(name = "Customers")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class CustomerController {

    private static final String NOT_ADMIN = "Not an administrator, or the CSRF token is missing.";
    private static final String NOT_FOUND = "No such customer in the organisation.";

    private final CustomerService service;

    CustomerController(CustomerService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "Customers in the user's organisation, sorted by name")
    @ApiResponse(responseCode = "403", description = "The user has no role yet.", content = @Content)
    List<CustomerResponse> list(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Parameter(description = "Also archived customers. Without it, only customers that can be chosen.")
                    @RequestParam(defaultValue = "false")
                    boolean includeArchived) {
        return service.list(user, includeArchived).stream().map(CustomerResponse::from).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a customer")
    @ApiResponse(responseCode = "201", description = "Created.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "409",
            description = "A customer with this name already exists, another active customer has the colour, "
                    + "or the organisation already has eight active customers.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CustomerResponse create(
            @AuthenticationPrincipal AuthenticatedUser admin, @Valid @RequestBody CustomerRequest request) {
        return CustomerResponse.from(
                service.create(
                        admin, request.name(), request.invoiced(), request.deliveryFeeApplies(), request.tagColour()));
    }

    @PutMapping("/{id}")
    @Operation(
            summary = "Change a customer's name, whether it is invoiced, whether it can be charged a delivery fee,"
                    + " and the colour of its tag")
    @ApiResponse(responseCode = "200", description = "Changed.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "Another customer has this name, or another active customer has the colour.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CustomerResponse change(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @PathVariable UUID id,
            @Valid @RequestBody CustomerRequest request) {
        return CustomerResponse.from(
                service.change(
                        admin, id, request.name(), request.invoiced(), request.deliveryFeeApplies(), request.tagColour()));
    }

    @PostMapping("/{id}/archive")
    @Operation(summary = "Archive a customer the garden no longer delivers to", description = "It keeps its history.")
    @ApiResponse(responseCode = "200", description = "Archived.")
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CustomerResponse archive(@AuthenticationPrincipal AuthenticatedUser admin, @PathVariable UUID id) {
        return CustomerResponse.from(service.archive(admin, id));
    }

    @PostMapping("/{id}/restore")
    @Operation(
            summary = "Make an archived customer available again",
            description = "It keeps its tag colour if no active customer has taken it, else it gets the first free one.")
    @ApiResponse(responseCode = "200", description = "Restored.")
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The organisation already has eight active customers.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CustomerResponse restore(@AuthenticationPrincipal AuthenticatedUser admin, @PathVariable UUID id) {
        return CustomerResponse.from(service.restore(admin, id));
    }
}
