package dk.harvestadmin.harvestplans;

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
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The week's harvest plan (US-HL-01) and its crops (US-HL-02). {@code GARDENER} and {@code ADMIN}
 * read plans, only {@code GARDENER} creates them and adds, changes and removes their crops.
 *
 * <p>The operations have ids of their own. springdoc numbers methods with the same name across
 * controllers ({@code list_7}), and new ones would renumber the existing operations in the contract.
 * The 200 answers are declared, because springdoc leaves them out of an operation that declares
 * other answers, and the web app's types come from them.
 */
@RestController
@RequestMapping("/api/v1/harvest-plans")
@Tag(name = "Harvest plans")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class HarvestPlanController {

    private static final String OK = "OK.";
    private static final String NO_ROLE = "The user has no role yet.";
    private static final String NOT_FOUND = "No such harvest plan in the organisation.";
    private static final String NOT_GARDENER = "Not a gardener, or the CSRF token is missing.";
    private static final String CLOSED = "The week is closed.";

    private final HarvestPlanService service;

    HarvestPlanController(HarvestPlanService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(
            operationId = "listHarvestPlans",
            summary = "Harvest plans in the user's organisation, the newest week first")
    @ApiResponse(responseCode = "200", description = OK)
    @ApiResponse(responseCode = "403", description = NO_ROLE, content = @Content)
    List<HarvestPlanSummaryResponse> list(@AuthenticationPrincipal AuthenticatedUser user) {
        return service.list(user).stream().map(HarvestPlanSummaryResponse::from).toList();
    }

    @GetMapping("/{id}")
    @Operation(operationId = "getHarvestPlan", summary = "One harvest plan with its items")
    @ApiResponse(responseCode = "200", description = OK)
    @ApiResponse(responseCode = "403", description = NO_ROLE, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    HarvestPlanResponse get(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return HarvestPlanResponse.from(service.get(user, id));
    }

    @GetMapping("/weeks/{isoYear}/{isoWeek}")
    @Operation(
            operationId = "getHarvestPlanWeek",
            summary = "An ISO week with its harvest plan, if it has one",
            description = "Says whether the week is closed and whether a new plan would copy the week before.")
    @ApiResponse(responseCode = "200", description = OK)
    @ApiResponse(
            responseCode = "400",
            description = "The week does not exist in the year.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NO_ROLE, content = @Content)
    HarvestPlanWeekResponse week(
            @AuthenticationPrincipal AuthenticatedUser user, @PathVariable int isoYear, @PathVariable int isoWeek) {
        return HarvestPlanWeekResponse.from(service.week(user, isoYear, isoWeek));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            operationId = "createHarvestPlan",
            summary = "Create a week's harvest plan",
            description = "A copy of the week before: the same crops, statuses and quantities, without archived"
                    + " crops. Empty if the week before has no plan.")
    @ApiResponse(responseCode = "201", description = "Created.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, or the week does not exist in the year.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_GARDENER, content = @Content)
    @ApiResponse(
            responseCode = "409",
            description = "The week already has a plan, or the week is closed.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    HarvestPlanResponse create(
            @AuthenticationPrincipal AuthenticatedUser gardener, @Valid @RequestBody CreateHarvestPlanRequest request) {
        return HarvestPlanResponse.from(service.create(gardener, request.isoYear(), request.isoWeek()));
    }

    @PostMapping("/{planId}/items")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            operationId = "addHarvestPlanItem",
            summary = "Add a crop to a week's harvest plan",
            description = "With its status, quantity as number × container, and note to the kitchens.")
    @ApiResponse(responseCode = "201", description = "Created.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, or the container is not one of the crop's.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_GARDENER, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such harvest plan or crop in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The crop is archived or already on the plan, or the week is closed.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    HarvestPlanItemResponse addItem(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @PathVariable UUID planId,
            @Valid @RequestBody AddHarvestPlanItemRequest request) {
        return HarvestPlanItemResponse.from(
                service.addItem(gardener, planId, request.cropId(), request.details()));
    }

    @PostMapping("/{planId}/items/batch")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            operationId = "addHarvestPlanItems",
            summary = "Add several crops to a week's harvest plan at once",
            description = "All of them or none. If some are archived or already on the plan, the 409 answer lists"
                    + " them.")
    @ApiResponse(responseCode = "201", description = "Created, in the order they were sent.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, a crop is sent twice, or a container is not one of its"
                    + " crop's.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_GARDENER, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such harvest plan or crop in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "Some crops are archived or already on the plan, or the week is closed.",
            content = @Content(schema = @Schema(implementation = CropsNotAddedResponse.class)))
    List<HarvestPlanItemResponse> addItems(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @PathVariable UUID planId,
            @Valid @RequestBody AddHarvestPlanItemsRequest request) {
        return service.addItems(gardener, planId, request.newItems()).stream()
                .map(HarvestPlanItemResponse::from)
                .toList();
    }

    @PatchMapping("/{planId}/items/{itemId}")
    @Operation(
            operationId = "changeHarvestPlanItem",
            summary = "Change a crop's status, quantity or note on a week's harvest plan",
            description = "Only what is sent is changed. An empty note removes the note. A field that is missing or null"
                    + " is not changed.")
    @ApiResponse(responseCode = "200", description = OK)
    @ApiResponse(
            responseCode = "400",
            description = "Nothing is sent, a field is invalid, only one of containerCount and containerId is sent, or"
                    + " a newly chosen container is not one of the crop's.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_GARDENER, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such harvest plan or item in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = CLOSED,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    HarvestPlanItemResponse changeItem(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @PathVariable UUID planId,
            @PathVariable UUID itemId,
            @Valid @RequestBody ChangeHarvestPlanItemRequest request) {
        return HarvestPlanItemResponse.from(service.changeItem(gardener, planId, itemId, request.change()));
    }

    @PatchMapping("/{planId}/items/batch")
    @Operation(
            operationId = "changeHarvestPlanItems",
            summary = "Set a status or a quantity on several crops of a week's harvest plan at once",
            description = "Only what is sent is changed. Crops that cannot use the container are not changed and are"
                    + " listed in the answer. If a crop is no longer on the plan, none are changed.")
    @ApiResponse(responseCode = "200", description = OK)
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid, a crop is sent twice, or both or neither of status and"
                    + " quantity are sent.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_GARDENER, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such harvest plan or crop in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "Some crops are no longer on the plan, or the week is closed.",
            content = @Content(schema = @Schema(implementation = CropsNotChangedResponse.class)))
    HarvestPlanItemsChangedResponse changeItems(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @PathVariable UUID planId,
            @Valid @RequestBody ChangeHarvestPlanItemsRequest request) {
        return HarvestPlanItemsChangedResponse.from(
                service.changeItems(gardener, planId, request.cropIds(), request.change()));
    }

    @GetMapping("/{planId}/ordered-crops")
    @Operation(
            operationId = "listOrderedCrops",
            summary = "The crops on a week's harvest plan that kitchens have ordered")
    @ApiResponse(responseCode = "200", description = OK)
    @ApiResponse(responseCode = "403", description = "Not a gardener.", content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = NOT_FOUND,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    OrderedCropsResponse orderedCrops(
            @AuthenticationPrincipal AuthenticatedUser gardener, @PathVariable UUID planId) {
        return new OrderedCropsResponse(service.orderedCrops(gardener, planId));
    }

    @DeleteMapping("/{planId}/items/{itemId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(
            operationId = "removeHarvestPlanItem",
            summary = "Remove a crop from a week's harvest plan",
            description = "The item is kept, marked deleted with who removed it and when.")
    @ApiResponse(responseCode = "204", description = "Removed.")
    @ApiResponse(responseCode = "403", description = NOT_GARDENER, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such harvest plan or item in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The week is closed, or kitchens have ordered the crop.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    void removeItem(
            @AuthenticationPrincipal AuthenticatedUser gardener,
            @PathVariable UUID planId,
            @PathVariable UUID itemId) {
        service.removeItem(gardener, planId, itemId);
    }
}
