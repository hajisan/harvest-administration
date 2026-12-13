package dk.harvestadmin.orders;

import dk.harvestadmin.auth.AuthenticatedUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The kitchens' orders from the week's harvest plan (US-BE-01). Only {@code KITCHEN} users linked
 * to a customer that is not archived read and order.
 */
@RestController
@RequestMapping("/api/v1/orders")
@Tag(name = "Orders")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class OrderController {

    private static final String OK = "OK.";
    private static final String NOT_A_LINKED_KITCHEN =
            "Not a kitchen, not linked to a customer that is not archived, or the CSRF token is missing.";

    private final OrderService service;

    OrderController(OrderService service) {
        this.service = service;
    }

    @GetMapping("/weeks/{isoYear}/{isoWeek}")
    @Operation(
            operationId = "getOrderWeek",
            summary = "An ISO week as the kitchen orders in it",
            description = "The days Monday to Saturday and whether each is open, the harvest plan's crops with both"
                    + " kitchens' lines and what is left to order, and what has been delivered to the kitchen's"
                    + " customer so far.")
    @ApiResponse(responseCode = "200", description = OK)
    @ApiResponse(
            responseCode = "400",
            description = "The week does not exist in the year.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_A_LINKED_KITCHEN, content = @Content)
    OrderWeekResponse week(
            @AuthenticationPrincipal AuthenticatedUser kitchen, @PathVariable int isoYear, @PathVariable int isoWeek) {
        return OrderWeekResponse.from(isoYear, isoWeek, service.week(kitchen, isoYear, isoWeek));
    }

    @PutMapping("/items/{itemId}/days/{day}")
    @Operation(
            operationId = "saveOrderCell",
            summary = "Set the kitchen's own lines for a crop on a day",
            description = "Lines with an id are changed, lines without one are added, and the kitchen's own lines that"
                    + " are left out are cancelled. Ordering more than the plan is allowed. A crop that cannot be"
                    + " ordered this week only allows cancelling.")
    @ApiResponse(responseCode = "200", description = "Saved. The crop's row with both kitchens' lines.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, the container is not one of the crop's, the day is a Sunday"
                    + " or not in the plan's week.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "403",
            description = NOT_A_LINKED_KITCHEN + " Or the lines are another customer's.",
            content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such harvest plan item or order line in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The day is over, or the crop cannot be ordered this week.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    OrderCropResponse saveCell(
            @AuthenticationPrincipal AuthenticatedUser kitchen,
            @PathVariable UUID itemId,
            @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day,
            @Valid @RequestBody OrderCellRequest request) {
        return OrderCropResponse.from(service.saveCell(
                kitchen,
                itemId,
                day,
                request.customerId(),
                request.lines().stream().map(OrderLineRequest::toInput).toList()));
    }
}
