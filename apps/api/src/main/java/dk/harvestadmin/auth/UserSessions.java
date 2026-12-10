package dk.harvestadmin.auth;

import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.security.core.session.SessionInformation;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.stereotype.Component;

/**
 * Ends a user's sessions on every device, e.g. when they are deactivated, their roles change or
 * their password is reset.
 *
 * <p>Each login is recorded in the {@link SessionRegistry}. Ending a session only marks it as
 * expired there: the user's next request is logged out and answered with 401 by the
 * {@code ConcurrentSessionFilter} (see {@link SecurityConfig}).
 */
@Component
public class UserSessions {

    private final SessionRegistry sessionRegistry;

    UserSessions(SessionRegistry sessionRegistry) {
        this.sessionRegistry = sessionRegistry;
    }

    public void endAllSessionsOf(UUID userId) {
        sessionsOf(userId).forEach(SessionInformation::expireNow);
    }

    /** Ends the user's sessions on other devices, e.g. after they changed their password on this one. */
    void endOtherSessionsOf(UUID userId, String keptSessionId) {
        sessionsOf(userId)
                .filter(session -> !session.getSessionId().equals(keptSessionId))
                .forEach(SessionInformation::expireNow);
    }

    private Stream<SessionInformation> sessionsOf(UUID userId) {
        return sessionRegistry.getAllPrincipals().stream()
                .filter(principal -> principal instanceof AuthenticatedUser user && user.id().equals(userId))
                .flatMap(principal -> sessionRegistry.getAllSessions(principal, false).stream());
    }
}
