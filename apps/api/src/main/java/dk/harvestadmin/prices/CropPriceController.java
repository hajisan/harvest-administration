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
 * Default prices per kg for every customer, with validity periods (US-PR-01). {@code GARDENER}
 * and {@code ADMIN} read them, only {@code ADMIN} creates, changes and deletes them, one at a time or
 * as a new price period for several crops (US-PR-06).
 */
@RestController
@RequestMapping("/api/v1/crop-prices")
@Tag(name = "Crop prices")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class CropPriceController {

    private static final String NOT_ADMIN = "Not an administrator, or the CSRF token is missing.";
    private static final String NOT_FOUND = "No such price in the organisation.";

    private final CropPriceService service;

    CropPriceController(CropPriceService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "Default prices in the user's organisation, the oldest first per crop")
    @ApiResponse(responseCode = "403", description = "The user has no role yet.", content = @Content)
    List<CropPriceResponse> list(@AuthenticationPrincipal AuthenticatedUser user) {
        return service.list(user).stream().map(CropPriceResponse::from).toList();
    }

    @GetMapping("/{id}")
    @Operation(summary = "One default price")
    @ApiResponse(responseCode = "403", description = "The user has no role yet.", content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CropPriceResponse get(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return CropPriceResponse.from(service.get(user, id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            summary = "Set a price from Monday of an ISO week",
            description = "The price is valid until the next price of the crop starts. The price valid on that"
                    + " Monday ends the day before.")
    @ApiResponse(responseCode = "201", description = "Created.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, or the week does not exist in the year.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such crop in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The crop already has a price that starts the same day.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CropPriceResponse create(
            @AuthenticationPrincipal AuthenticatedUser admin, @Valid @RequestBody CropPriceRequest request) {
        CropPrice price = service.create(
                admin, request.cropId(), request.fromYear(), request.fromWeek(), request.pricePerKg());
        return CropPriceResponse.from(price);
    }

    @PostMapping("/new-period")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            summary = "Start a new price period from Monday of an ISO week",
            description = "Each price is created as a single new price is: valid until the crop's next price starts,"
                    + " and the crop's price valid on that Monday ends the day before. All prices are saved or"
                    + " none.")
    @ApiResponse(responseCode = "201", description = "Created, in the order of the request.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, the week does not exist in the year, there are no prices,"
                    + " or a crop is there twice.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "A crop is not in the organisation. No price is saved.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "A crop already has a price that starts the same day. No price is saved.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    List<CropPriceResponse> startPeriod(
            @AuthenticationPrincipal AuthenticatedUser admin, @Valid @RequestBody NewPricePeriodRequest request) {
        return service.startPeriod(admin, request.fromYear(), request.fromWeek(), request.prices()).stream()
                .map(CropPriceResponse::from)
                .toList();
    }

    @PutMapping("/{id}")
    @Operation(summary = "Correct the price of a period", description = "The period stays the same.")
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
    CropPriceResponse changePrice(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @PathVariable UUID id,
            @Valid @RequestBody PriceChangeRequest request) {
        return CropPriceResponse.from(service.changePrice(admin, id, request.pricePerKg()));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(
            summary = "Delete a price",
            description = "The price before it, if it ended the day before, takes over the deleted period.")
    @ApiResponse(responseCode = "204", description = "Deleted.")
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    void delete(@AuthenticationPrincipal AuthenticatedUser admin, @PathVariable UUID id) {
        service.delete(admin, id);
    }
}
