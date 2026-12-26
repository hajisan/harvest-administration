package dk.harvestadmin.users;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.Role;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

/** A user as administrators see it. Never contains the password or its hash. Optional values are left out when missing. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record UserResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED) String name,
        @Schema(requiredMode = REQUIRED) String email,
        @Schema(requiredMode = REQUIRED) List<Role> roles,
        @Schema(requiredMode = REQUIRED) boolean active,
        @Schema(requiredMode = REQUIRED, description = "Has a temporary password and not yet chosen their own.")
                boolean mustChangePassword,
        @Schema(description = "The customer a kitchen user orders for. Missing when not linked.") UUID customerId) {

    static UserResponse from(AppUser user) {
        List<Role> sortedRoles = user.getRoles().stream().sorted().toList();
        return new UserResponse(
                user.getId(),
                user.getName(),
                user.getEmail(),
                sortedRoles,
                user.isActive(),
                user.isMustChangePassword(),
                user.getCustomerId());
    }
}
