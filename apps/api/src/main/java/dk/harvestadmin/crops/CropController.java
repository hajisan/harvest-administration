package dk.harvestadmin.crops;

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
 * Crops (US-MD-01). Every role reads them, only {@code ADMIN} creates, changes and archives them.
 * There is no delete: a crop that is no longer grown is archived and keeps its history.
 */
@RestController
@RequestMapping("/api/v1/crops")
@Tag(name = "Crops")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class CropController {

    private static final String BAD_REQUEST = "A field is missing or invalid, or only one expected week is given.";
    private static final String NOT_ADMIN = "Not an administrator, or the CSRF token is missing.";

    private final CropService service;

    CropController(CropService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "Crops in the user's organisation, sorted by name and variety")
    @ApiResponse(responseCode = "403", description = "The user has no role yet.", content = @Content)
    List<CropResponse> list(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Parameter(description = "Also archived crops. Without it, only crops that can be chosen.")
                    @RequestParam(defaultValue = "false")
                    boolean includeArchived) {
        return service.list(user, includeArchived).stream().map(CropResponse::from).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a crop")
    @ApiResponse(responseCode = "201", description = "Created.")
    @ApiResponse(
            responseCode = "400",
            description = BAD_REQUEST,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "The category, plant family or a container is not in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "A crop with this name and variety already exists.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CropResponse create(@AuthenticationPrincipal AuthenticatedUser admin, @Valid @RequestBody CropRequest request) {
        return CropResponse.from(service.create(admin, request.toDetails()));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Change a crop", description = "Replaces every value, including the containers.")
    @ApiResponse(responseCode = "200", description = "Changed.")
    @ApiResponse(
            responseCode = "400",
            description = BAD_REQUEST,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "The crop, its category, plant family or a container is not in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "Another crop has this name and variety.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CropResponse change(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @PathVariable UUID id,
            @Valid @RequestBody CropRequest request) {
        return CropResponse.from(service.change(admin, id, request.toDetails()));
    }

    @PostMapping("/{id}/archive")
    @Operation(summary = "Archive a crop that is no longer grown", description = "It keeps its history.")
    @ApiResponse(responseCode = "200", description = "Archived.")
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such crop in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CropResponse archive(@AuthenticationPrincipal AuthenticatedUser admin, @PathVariable UUID id) {
        return CropResponse.from(service.archive(admin, id));
    }

    @PostMapping("/{id}/restore")
    @Operation(summary = "Make an archived crop available again")
    @ApiResponse(responseCode = "200", description = "Restored.")
    @ApiResponse(responseCode = "403", description = NOT_ADMIN, content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such crop in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    CropResponse restore(@AuthenticationPrincipal AuthenticatedUser admin, @PathVariable UUID id) {
        return CropResponse.from(service.restore(admin, id));
    }
}
