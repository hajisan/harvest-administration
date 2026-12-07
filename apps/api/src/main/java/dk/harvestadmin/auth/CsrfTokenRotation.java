package dk.harvestadmin.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.authentication.logout.LogoutHandler;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfTokenRepository;

/**
 * Replaces the CSRF token at login and logout and sends the new one in the same response.
 *
 * <p>A new token at login means a token that leaked before login is worthless afterwards. Sending
 * it right away means the web app can make its next state-changing request (e.g. log out right
 * after logging in, or log in again right after logging out) without fetching a token first.
 */
class CsrfTokenRotation implements SessionAuthenticationStrategy, LogoutHandler {

    private final CsrfAuthenticationStrategy replaceToken;

    CsrfTokenRotation(CsrfTokenRepository csrfTokenRepository) {
        this.replaceToken = new CsrfAuthenticationStrategy(csrfTokenRepository);
    }

    @Override
    public void onAuthentication(Authentication authentication, HttpServletRequest request, HttpServletResponse response) {
        replaceToken.onAuthentication(authentication, request, response);
        CsrfCookieFilter.writeTokenCookie(request);
    }

    @Override
    public void logout(HttpServletRequest request, HttpServletResponse response, Authentication authentication) {
        onAuthentication(authentication, request, response);
    }
}
