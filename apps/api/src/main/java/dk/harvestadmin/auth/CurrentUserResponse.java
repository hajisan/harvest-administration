package dk.harvestadmin.auth;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

/** The logged-in user and their roles. The web app chooses the start page from the roles. */
public record CurrentUserResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED) String name,
        @Schema(requiredMode = REQUIRED) String email,
        @Schema(requiredMode = REQUIRED) List<Role> roles) {

    static CurrentUserResponse from(AuthenticatedUser user) {
        List<Role> sortedRoles = user.roles().stream().sorted().toList();
        return new CurrentUserResponse(user.id(), user.name(), user.email(), sortedRoles);
    }
}
