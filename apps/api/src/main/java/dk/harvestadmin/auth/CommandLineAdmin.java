package dk.harvestadmin.auth;

import java.util.function.Function;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * Lets a command the operator runs on the server act as one of the farm's administrators, e.g. the
 * spreadsheet import (US-IM-01). There is no login and no session: the operator already has the
 * server, and the command names the administrator by e-mail. The services then check access with
 * {@code @PreAuthorize} and find the organisation as for a request (ADR-0009), and what the command
 * creates is recorded as made by that administrator.
 *
 * <p>Only an active administrator who has chosen their own password is accepted. A user with a
 * temporary password has no roles until they have chosen one (US-AU-03), so they could not do this
 * in the app either.
 */
@Component
public class CommandLineAdmin {

    private final AppUserRepository users;

    CommandLineAdmin(AppUserRepository users) {
        this.users = users;
    }

    /**
     * Runs the work as the administrator with the e-mail and returns its result. The administrator
     * is only signed in on the current thread and only while the work runs.
     *
     * @throws AdminRefusedException if there is no such user, or they are not an active
     *     administrator with their own password
     */
    public <T> T runAs(String email, Function<AuthenticatedUser, T> work) {
        AuthenticatedUser admin = new AuthenticatedUser(findAdmin(email));
        admin.eraseCredentials();
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(admin, null, admin.getAuthorities()));
        SecurityContextHolder.setContext(context);
        try {
            return work.apply(admin);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private AppUser findAdmin(String email) {
        AppUser user = users.findByEmail(AppUser.normaliseEmail(email))
                .orElseThrow(() -> new AdminRefusedException("No user has the e-mail " + email));
        if (!user.isActive()) {
            throw new AdminRefusedException(email + " is deactivated");
        }
        if (!user.getRoles().contains(Role.ADMIN)) {
            throw new AdminRefusedException(email + " is not an administrator");
        }
        if (user.isMustChangePassword()) {
            throw new AdminRefusedException(
                    email + " has a temporary password. Log in to the app and choose a password first");
        }
        return user;
    }

    /** The command was not run. The message tells the operator why. */
    public static class AdminRefusedException extends RuntimeException {

        AdminRefusedException(String message) {
            super(message);
        }
    }
}
