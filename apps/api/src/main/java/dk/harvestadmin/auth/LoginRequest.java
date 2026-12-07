package dk.harvestadmin.auth;

import jakarta.validation.constraints.NotBlank;

/** E-mail and password typed on the login page. */
public record LoginRequest(@NotBlank String email, @NotBlank String password) {

    /** Keeps the password out of logs and error messages that print the request. */
    @Override
    public String toString() {
        return "LoginRequest[email=" + email + ", password=***]";
    }
}
