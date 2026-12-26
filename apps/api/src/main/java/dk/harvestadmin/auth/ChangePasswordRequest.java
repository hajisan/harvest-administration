package dk.harvestadmin.auth;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * A user replaces their password (US-AU-03). The current password is required, so someone who
 * finds a logged-in device cannot take over the account.
 *
 * <p>The current password has no length rule: the first administrator's password comes from the
 * environment and is not limited like passwords chosen in the app. The new one follows the same
 * rules as a temporary password set by an administrator (8 to 64 characters, see
 * {@code dk.harvestadmin.users.CreateUserRequest}).
 */
public record ChangePasswordRequest(
        @Schema(requiredMode = REQUIRED) @NotBlank String currentPassword,
        @Schema(requiredMode = REQUIRED, minLength = 8, maxLength = 64) @NotNull @Size(min = 8, max = 64)
                String newPassword) {

    /** Keeps the passwords out of logs and error messages that print the request. */
    @Override
    public String toString() {
        return "ChangePasswordRequest[currentPassword=***, newPassword=***]";
    }
}
