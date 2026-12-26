package dk.harvestadmin.containers;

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

/** Containers with tare (US-MD-03). Every role reads them, only {@code ADMIN} changes them. */
@RestController
@RequestMapping("/api/v1/containers")
@Tag(name = "Containers")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class ContainerController {

    private static final String INVALID = "A field is missing or invalid, or the container it counts as counts as"
            + " another container, counts as itself, or others count as this one.";

    private final ContainerService service;

    ContainerController(ContainerService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "Containers in the user's organisation, sorted by name")
    @ApiResponse(responseCode = "403", description = "The user has no role yet.", content = @Content)
    List<ContainerResponse> list(@AuthenticationPrincipal AuthenticatedUser user) {
        return service.list(user).stream().map(ContainerResponse::from).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            summary = "Create a container with its tare and icon",
            description = "It may count as a fraction of another container, e.g. a half crate as 0.5 crate.")
    @ApiResponse(responseCode = "201", description = "Created.")
    @ApiResponse(
            responseCode = "400",
            description = INVALID,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "403",
            description = "Not an administrator, or the CSRF token is missing.",
            content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "The container it counts as is not in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "A container with this name already exists.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    ContainerResponse create(
            @AuthenticationPrincipal AuthenticatedUser admin, @Valid @RequestBody ContainerRequest request) {
        return ContainerResponse.from(service.create(
                admin, request.name(), request.icon(), request.tareGrams(), request.countsAsDomain()));
    }

    @PutMapping("/{id}")
    @Operation(
            summary = "Change a container's name, icon, tare and the container it counts as",
            description = "Old weighings keep the tare they were weighed with. Without countsAs the container"
                    + " counts as no other container.")
    @ApiResponse(responseCode = "200", description = "Changed.")
    @ApiResponse(
            responseCode = "400",
            description = INVALID,
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "403",
            description = "Not an administrator, or the CSRF token is missing.",
            content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such container, or container it counts as, in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "Another container has this name.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    ContainerResponse change(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @PathVariable UUID id,
            @Valid @RequestBody ContainerRequest request) {
        return ContainerResponse.from(service.change(
                admin, id, request.name(), request.icon(), request.tareGrams(), request.countsAsDomain()));
    }
}
