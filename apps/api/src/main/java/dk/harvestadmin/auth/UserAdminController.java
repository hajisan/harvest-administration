package dk.harvestadmin.auth;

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
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * User administration for administrators (US-AU-02, US-AU-03). Only {@code ADMIN} gets past the
 * filter chain.
 */
@RestController
@RequestMapping("/api/v1/users")
@Tag(name = "Users")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
@ApiResponse(
        responseCode = "403",
        description = "Not an administrator, or the CSRF token is missing.",
        content = @Content)
class UserAdminController {

    private final UserAdministration administration;

    UserAdminController(UserAdministration administration) {
        this.administration = administration;
    }

    @GetMapping
    @Operation(summary = "Users in the administrator's organisation")
    List<UserResponse> list(@AuthenticationPrincipal AuthenticatedUser admin) {
        return administration.list(admin).stream().map(UserResponse::from).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a user with a temporary password and one or more roles")
    @ApiResponse(responseCode = "201", description = "Created.")
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing or invalid.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "A user with this e-mail already exists.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    UserResponse create(@AuthenticationPrincipal AuthenticatedUser admin, @Valid @RequestBody CreateUserRequest request) {
        return UserResponse.from(administration.create(
                admin, request.name(), request.email(), request.temporaryPassword(), request.roles()));
    }

    @PutMapping("/{id}/roles")
    @Operation(summary = "Replace a user's roles")
    @ApiResponse(responseCode = "200", description = "Changed.")
    @ApiResponse(
            responseCode = "404",
            description = "No such user in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "An administrator cannot remove their own admin role.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    UserResponse changeRoles(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @PathVariable UUID id,
            @Valid @RequestBody ChangeRolesRequest request) {
        return UserResponse.from(administration.changeRoles(admin, id, request.roles()));
    }

    @PutMapping("/{id}/active")
    @Operation(summary = "Deactivate or reactivate a user")
    @ApiResponse(responseCode = "200", description = "Changed.")
    @ApiResponse(
            responseCode = "404",
            description = "No such user in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "An administrator cannot deactivate themselves.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    UserResponse changeActive(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @PathVariable UUID id,
            @Valid @RequestBody ChangeActiveRequest request) {
        return UserResponse.from(administration.changeActive(admin, id, request.active()));
    }

    @PutMapping("/{id}/password")
    @Operation(
            summary = "Reset a user's password",
            description = "Sets a new temporary password. The old one stops working, the user's sessions end, "
                    + "and the user must choose their own password at the next login.")
    @ApiResponse(responseCode = "200", description = "Reset.")
    @ApiResponse(
            responseCode = "400",
            description = "The temporary password is missing or has the wrong length.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "404",
            description = "No such user in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "An administrator cannot reset their own password.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    UserResponse resetPassword(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @PathVariable UUID id,
            @Valid @RequestBody ResetPasswordRequest request) {
        return UserResponse.from(administration.resetPassword(admin, id, request.temporaryPassword()));
    }

    @ExceptionHandler
    ProblemDetail emailAlreadyInUse(EmailAlreadyInUseException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
    }

    @ExceptionHandler
    ProblemDetail ownAdminAccess(OwnAdminAccessException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
    }

    @ExceptionHandler
    ProblemDetail userNotFound(UserNotFoundException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }
}
