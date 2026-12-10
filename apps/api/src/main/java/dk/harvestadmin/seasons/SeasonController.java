package dk.harvestadmin.seasons;

import dk.harvestadmin.auth.AuthenticatedUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Seasons in ISO weeks (US-MD-04). Every role reads them, only {@code ADMIN} creates, changes and
 * deletes them. Every answer carries the season's dates in a year, so clients never work out ISO
 * weeks themselves.
 */
@RestController
@RequestMapping("/api/v1/seasons")
@Tag(name = "Seasons")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class SeasonController {

    private static final String NOT_ADMIN = "Not an administrator, or the CSRF token is missing.";
    private static final String NOT_FOUND = "No such season in the organisation.";
    private static final String YEAR = "The year the season starts in, for its dates. A season across the new"
            + " year belongs to the year it starts in.";
    private static final int FIRST_YEAR = 2000;
    private static final int LAST_YEAR = 2100;

    private final SeasonService service;

    SeasonController(SeasonService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "Seasons in the user's organisation with their dates in a year, in the order they start")
    @ApiResponse(responseCode = "400", description = "The year is missing or outside 2000 to 2100.", content = @Content)
    @ApiResponse(responseCode = "403", description = "The user has no role yet.", content = @Content)
    List<SeasonResponse> list(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Parameter(description = YEAR, example = "2026") @RequestParam @Min(FIRST_YEAR) @Max(LAST_YEAR)
                    int year) {
        return service.list(user).stream()
                .map(season -> SeasonResponse.from(season, year))
                .toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a season")
    @ApiResponse(responseCode = "201", description = "Created.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "409",
            description = "A season with this name already exists.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    SeasonResponse create(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @Parameter(description = YEAR, example = "2026") @RequestParam @Min(FIRST_YEAR) @Max(LAST_YEAR)
                    int year,
            @Valid @RequestBody SeasonRequest request) {
        Season season = service.create(admin, request.name(), request.fromWeek(), request.toWeek());
        return SeasonResponse.from(season, year);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Change a season's name and weeks")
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
            description = "Another season has this name.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    SeasonResponse change(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @PathVariable UUID id,
            @Parameter(description = YEAR, example = "2026") @RequestParam @Min(FIRST_YEAR) @Max(LAST_YEAR)
                    int year,
            @Valid @RequestBody SeasonRequest request) {
        Season season = service.change(admin, id, request.name(), request.fromWeek(), request.toWeek());
        return SeasonResponse.from(season, year);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete a season")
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
