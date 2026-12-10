package dk.harvestadmin.users;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * A new temporary password set by an administrator (US-AU-03). Same length rules as when a user is
 * created, see {@link CreateUserRequest}.
 */
public record ResetPasswordRequest(
        @Schema(requiredMode = REQUIRED, minLength = 8, maxLength = 64) @NotNull @Size(min = 8, max = 64)
                String temporaryPassword) {

    /** Keeps the password out of logs and error messages that print the request. */
    @Override
    public String toString() {
        return "ResetPasswordRequest[temporaryPassword=***]";
    }
}
