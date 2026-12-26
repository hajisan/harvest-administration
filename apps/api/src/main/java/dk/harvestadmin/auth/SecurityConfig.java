package dk.harvestadmin.auth;

import jakarta.servlet.DispatcherType;
import java.time.Clock;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.security.core.session.SessionRegistryImpl;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.logout.CompositeLogoutHandler;
import org.springframework.security.web.authentication.logout.CookieClearingLogoutHandler;
import org.springframework.security.web.authentication.logout.LogoutHandler;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.CompositeSessionAuthenticationStrategy;
import org.springframework.security.web.authentication.session.RegisterSessionAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.savedrequest.NullRequestCache;
import org.springframework.security.web.session.ConcurrentSessionFilter;
import org.springframework.security.web.session.HttpSessionEventPublisher;
import org.springframework.security.web.session.SessionInformationExpiredStrategy;

/**
 * Session-based login with CSRF protection (ADR-0003, ADR-0006).
 *
 * <ul>
 *   <li>The session lives on the server. The browser only holds the session id in an
 *       {@code HttpOnly} cookie, which JavaScript cannot read.
 *   <li>Because the browser sends that cookie automatically, every state-changing request must
 *       also carry a CSRF token: the web app reads it from the {@code XSRF-TOKEN} cookie and sends
 *       it back in the {@code X-XSRF-TOKEN} header. Another site cannot read the cookie, so it
 *       cannot forge the header.
 *   <li>Login, logout, the health check and the OpenAPI document are public. Everything else
 *       requires a logged-in user and answers 401 otherwise.
 *   <li>A user who logged in with a temporary password may only read who they are, log out and
 *       choose a new password (US-AU-03). Everything else answers 403 until they have.
 *   <li>Every login is recorded in a session registry, so an administrator can end a user's
 *       sessions (deactivation, role change, password reset). An ended session is logged out on
 *       its next request.
 *   <li>What the offline queue sends says who made it, and is refused when another user is logged in
 *       (see {@link RegisteredByFilter}).
 *   <li>By URL, everything that is not public requires a login and at least one role, except
 *       reading who one is and choosing a password, which only require a login. Only user
 *       administration also has its role checked by URL. Every other role check is
 *       {@code @PreAuthorize} on the service methods. A new endpoint that forgets it is open to
 *       every role, and the access table in the tests ({@code AccessTable}) catches that.
 * </ul>
 */
@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    static final String SESSION_COOKIE = "JSESSIONID";

    private final boolean secureCookies;

    SecurityConfig(@Value("${server.servlet.session.cookie.secure:true}") boolean secureCookies) {
        this.secureCookies = secureCookies;
    }

    /**
     * The rules for every HTTP request. Only in the web application: the operator's
     * {@code --recover-admin} command starts without a web server, where there are no requests to
     * protect and Spring Security cannot build a filter chain (#85).
     */
    @Bean
    @ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            CookieCsrfTokenRepository csrfTokenRepository,
            SessionRegistry sessionRegistry,
            LogoutHandler logoutHandler)
            throws Exception {
        http.authorizeHttpRequests(requests -> requests
                        // Lets error responses (e.g. 403 from the CSRF check) reach the client
                        // instead of being turned into 401 for anonymous users.
                        .dispatcherTypeMatchers(DispatcherType.ERROR)
                        .permitAll()
                        .requestMatchers("/actuator/health", "/actuator/health/**")
                        .permitAll()
                        .requestMatchers("/v3/api-docs", "/v3/api-docs/**")
                        .permitAll()
                        .requestMatchers("/api/v1/auth/login", "/api/v1/auth/logout")
                        .permitAll()
                        // Open to a user who still has a temporary password, so they can choose a new one.
                        .requestMatchers("/api/v1/auth/me", "/api/v1/auth/password")
                        .authenticated()
                        .requestMatchers("/api/v1/users", "/api/v1/users/**")
                        .hasRole(Role.ADMIN.name())
                        // Every user has at least one role. A user with a temporary password has none
                        // in the session (see AuthenticatedUser), so they are refused here.
                        .anyRequest()
                        .hasAnyRole(Role.GARDENER.name(), Role.KITCHEN.name(), Role.ADMIN.name()))
                .csrf(csrf -> csrf.spa().csrfTokenRepository(csrfTokenRepository))
                .addFilterAfter(new CsrfCookieFilter(), CsrfFilter.class)
                .addFilter(endedSessionFilter(sessionRegistry, logoutHandler))
                // After the checks of login, CSRF and URL, so those answer first.
                .addFilterAfter(new RegisteredByFilter(), AuthorizationFilter.class)
                // The API never redirects after login, so rejected requests need not be remembered
                // (remembering them would create a session for anonymous callers).
                .requestCache(cache -> cache.requestCache(new NullRequestCache()))
                // Login and logout are endpoints in AuthController, so Spring's own pages and
                // filters for them are switched off.
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .exceptionHandling(exceptions ->
                        exceptions.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)));
        return http.build();
    }

    /**
     * Logs out a session that was ended through {@link UserSessions}, with the same steps as
     * {@code /logout}, and answers 401 like any request without a session. Spring's default would
     * answer with a text message instead.
     */
    private static ConcurrentSessionFilter endedSessionFilter(
            SessionRegistry sessionRegistry, LogoutHandler logoutHandler) {
        SessionInformationExpiredStrategy unauthorized =
                event -> event.getResponse().setStatus(HttpStatus.UNAUTHORIZED.value());
        ConcurrentSessionFilter filter = new ConcurrentSessionFilter(sessionRegistry, unauthorized);
        filter.setLogoutHandlers(List.of(logoutHandler));
        return filter;
    }

    /**
     * Which sessions each user has. Kept in memory like the sessions themselves (ADR-0006), so both
     * are lost together when the API restarts.
     */
    @Bean
    SessionRegistry sessionRegistry() {
        return new SessionRegistryImpl();
    }

    /**
     * Tells the session registry when a session times out, is invalidated or changes id, so ended
     * sessions do not pile up in it. Spring Boot registers it as a servlet listener.
     */
    @Bean
    HttpSessionEventPublisher httpSessionEventPublisher() {
        return new HttpSessionEventPublisher();
    }

    /** The CSRF token cookie. Readable by JavaScript on purpose, so the web app can copy it into a header. */
    @Bean
    CookieCsrfTokenRepository csrfTokenRepository() {
        CookieCsrfTokenRepository repository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        repository.setCookieCustomizer(cookie -> cookie.secure(secureCookies).sameSite("Lax"));
        return repository;
    }

    /** Stores the logged-in user in the server-side session. */
    @Bean
    SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    /**
     * What happens at login: new session id (against session fixation), the session is recorded
     * in the session registry under the user, and a new CSRF token. AuthController calls this
     * itself, because login does not go through Spring's form login.
     */
    @Bean
    SessionAuthenticationStrategy sessionAuthenticationStrategy(
            CookieCsrfTokenRepository csrfTokenRepository, SessionRegistry sessionRegistry) {
        return new CompositeSessionAuthenticationStrategy(List.of(
                new ChangeSessionIdAuthenticationStrategy(),
                new RegisterSessionAuthenticationStrategy(sessionRegistry),
                new CsrfTokenRotation(csrfTokenRepository)));
    }

    /** What happens at logout: end the session, delete the session cookie and replace the CSRF token. */
    @Bean
    LogoutHandler logoutHandler(CookieCsrfTokenRepository csrfTokenRepository) {
        return new CompositeLogoutHandler(
                new SecurityContextLogoutHandler(),
                new CookieClearingLogoutHandler(SESSION_COOKIE),
                new CsrfTokenRotation(csrfTokenRepository));
    }

    /**
     * Checks e-mail and password against the stored BCrypt hash.
     *
     * <p>Whether the user is active is checked only after the password, so an inactive account
     * answers as slowly as any other, and its existence cannot be guessed from the response time.
     * For unknown e-mails Spring compares against a dummy hash for the same reason.
     */
    @Bean
    AuthenticationManager authenticationManager(UserDetailsService userDetailsService, PasswordEncoder passwordEncoder) {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider(userDetailsService);
        provider.setPasswordEncoder(passwordEncoder);
        provider.setPreAuthenticationChecks(user -> {});
        provider.setPostAuthenticationChecks(user -> {
            if (!user.isEnabled()) {
                throw new DisabledException("User is inactive");
            }
        });
        return new ProviderManager(provider);
    }

    /**
     * BCrypt by default. Hashes are stored with a prefix such as {@code {bcrypt}}, so the algorithm
     * can be changed later without breaking existing passwords.
     */
    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    @Bean
    LoginAttemptLimiter loginAttemptLimiter() {
        return new LoginAttemptLimiter(Clock.systemUTC());
    }
}
