package dk.harvestadmin.users;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import dk.harvestadmin.auth.Role;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.Set;

/**
 * A new user as an administrator enters it. The password is temporary and is changed by the user.
 *
 * <p>BCrypt only uses the first 72 bytes of a password, so longer passwords are rejected instead of
 * being cut silently. 64 characters stays under that limit for most text.
 */
public record CreateUserRequest(
        @Schema(requiredMode = REQUIRED) @NotBlank @Size(max = 200) String name,
        @Schema(requiredMode = REQUIRED) @NotBlank @Email @Size(max = 254) String email,
        @Schema(requiredMode = REQUIRED, minLength = 8, maxLength = 64) @NotNull @Size(min = 8, max = 64)
                String temporaryPassword,
        @Schema(requiredMode = REQUIRED) @NotEmpty Set<@NotNull Role> roles) {

    /** Keeps the password out of logs and error messages that print the request. */
    @Override
    public String toString() {
        return "CreateUserRequest[name=" + name + ", email=" + email + ", temporaryPassword=***, roles=" + roles + "]";
    }
}
