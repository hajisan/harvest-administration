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
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The week's harvest plan (US-HL-01). Every role reads plans, only {@code GARDENER} creates them.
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
    @ApiResponse(
            responseCode = "403",
            description = "Not a gardener, or the CSRF token is missing.",
            content = @Content)
    @ApiResponse(
            responseCode = "409",
            description = "The week already has a plan, or the week is closed.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    HarvestPlanResponse create(
            @AuthenticationPrincipal AuthenticatedUser gardener, @Valid @RequestBody CreateHarvestPlanRequest request) {
        return HarvestPlanResponse.from(service.create(gardener, request.isoYear(), request.isoWeek()));
    }
}
