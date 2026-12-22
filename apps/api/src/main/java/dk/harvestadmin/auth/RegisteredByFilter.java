package dk.harvestadmin.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Refuses a request that was made by another user than the one logged in (US-OF-02, ADR-0006).
 *
 * <p>The web app's offline queue sends what a gardener registered some time ago. If another user
 * logs in in the same browser meanwhile, the session cookie is theirs, and the registration would be
 * saved in their name. So the queue says who made it in {@value #HEADER}, and a request whose value
 * is not the logged-in user's id is answered 412 before anything is read or saved.
 *
 * <p>The value is only compared, never used as an identity: who a registration is saved for is still
 * the session's user. A false value can only have the sender's own request refused. A request without
 * the header is not checked, which is every request that does not come from the queue.
 */
public class RegisteredByFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-Registered-By";

    /** For the OpenAPI document of the endpoints the queue uses. */
    public static final String HEADER_DESCRIPTION = "The id of the user who made the registration, when it is sent"
            + " from the offline queue. Only compared with the logged-in user, never used as an identity. Without"
            + " it, nothing is compared.";

    public static final String REFUSED = "Another user than the one in " + HEADER + " is logged in. Nothing is saved.";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String registeredBy = request.getHeader(HEADER);
        if (registeredBy != null && !registeredBy.equals(loggedInUserId())) {
            response.setStatus(HttpStatus.PRECONDITION_FAILED.value());
            return;
        }
        chain.doFilter(request, response);
    }

    private static String loggedInUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null && authentication.getPrincipal() instanceof AuthenticatedUser user
                ? user.id().toString()
                : null;
    }
}
