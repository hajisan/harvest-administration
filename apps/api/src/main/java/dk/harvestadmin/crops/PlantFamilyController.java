package dk.harvestadmin.crops;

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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Plant families of crops (US-MD-01). Every role reads them, only {@code ADMIN} changes them. */
@RestController
@RequestMapping("/api/v1/plant-families")
@Tag(name = "Crops")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class PlantFamilyController {

    private final PlantFamilyService service;

    PlantFamilyController(PlantFamilyService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "Plant families in the user's organisation, sorted by name")
    @ApiResponse(responseCode = "403", description = "The user has no role yet.", content = @Content)
    List<PlantFamilyResponse> list(@AuthenticationPrincipal AuthenticatedUser user) {
        return service.list(user).stream().map(PlantFamilyResponse::from).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a plant family")
    @ApiResponse(responseCode = "201", description = "Created.")
    @ApiResponse(
            responseCode = "400",
            description = "The name is missing or too long.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "403",
            description = "Not an administrator, or the CSRF token is missing.",
            content = @Content)
    @ApiResponse(
            responseCode = "409",
            description = "A plant family with this name already exists.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    PlantFamilyResponse create(@AuthenticationPrincipal AuthenticatedUser admin, @Valid @RequestBody PlantFamilyRequest request) {
        return PlantFamilyResponse.from(service.create(admin, request.name()));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Rename a plant family", description = "Crops in it keep it under the new name.")
    @ApiResponse(responseCode = "200", description = "Renamed.")
    @ApiResponse(
            responseCode = "400",
            description = "The name is missing or too long.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "403",
            description = "Not an administrator, or the CSRF token is missing.",
            content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such plant family in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "Another plant family has this name.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    PlantFamilyResponse rename(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @PathVariable UUID id,
            @Valid @RequestBody PlantFamilyRequest request) {
        return PlantFamilyResponse.from(service.rename(admin, id, request.name()));
    }
}
