package dk.harvestadmin.users;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import dk.harvestadmin.auth.Role;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.util.Set;

/** The complete set of roles a user should have. A user always has at least one. */
public record ChangeRolesRequest(@Schema(requiredMode = REQUIRED) @NotEmpty Set<@NotNull Role> roles) {}
