package dk.harvestadmin.auth;

import java.util.UUID;
import org.springframework.security.core.session.SessionInformation;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.stereotype.Component;

/**
 * Ends a user's sessions on every device, e.g. when they are deactivated or their roles change.
 *
 * <p>Each login is recorded in the {@link SessionRegistry}. Ending a session only marks it as
 * expired there: the user's next request is logged out and answered with 401 by the
 * {@code ConcurrentSessionFilter} (see {@link SecurityConfig}).
 */
@Component
class UserSessions {

    private final SessionRegistry sessionRegistry;

    UserSessions(SessionRegistry sessionRegistry) {
        this.sessionRegistry = sessionRegistry;
    }

    void endAllSessionsOf(UUID userId) {
        sessionRegistry.getAllPrincipals().stream()
                .filter(principal -> principal instanceof AuthenticatedUser user && user.id().equals(userId))
                .flatMap(principal -> sessionRegistry.getAllSessions(principal, false).stream())
                .forEach(SessionInformation::expireNow);
    }
}
