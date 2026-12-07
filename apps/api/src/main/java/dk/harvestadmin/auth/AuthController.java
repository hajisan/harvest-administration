package dk.harvestadmin.auth;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.time.Duration;
import java.util.Optional;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.web.authentication.logout.LogoutHandler;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Login, logout and the current user (US-AU-01, ADR-0006).
 *
 * <p>Login is a JSON endpoint instead of Spring's form login, so the web app gets JSON answers and
 * the endpoints are part of the OpenAPI contract. The steps are the ones Spring's own login filter
 * takes: check the password, start a fresh session, store the user in it.
 */
@RestController
@RequestMapping("/api/v1/auth")
@Tag(name = "Authentication")
class AuthController {

    /** The same answer for an unknown e-mail, a wrong password and an inactive user. */
    private static final String LOGIN_FAILED = "Wrong e-mail or password";

    private final AuthenticationManager authenticationManager;
    private final SessionAuthenticationStrategy sessionAuthenticationStrategy;
    private final SecurityContextRepository securityContextRepository;
    private final LogoutHandler logoutHandler;
    private final LoginAttemptLimiter loginAttemptLimiter;
    private final SecurityContextHolderStrategy securityContextHolderStrategy =
            SecurityContextHolder.getContextHolderStrategy();

    AuthController(
            AuthenticationManager authenticationManager,
            SessionAuthenticationStrategy sessionAuthenticationStrategy,
            SecurityContextRepository securityContextRepository,
            LogoutHandler logoutHandler,
            LoginAttemptLimiter loginAttemptLimiter) {
        this.authenticationManager = authenticationManager;
        this.sessionAuthenticationStrategy = sessionAuthenticationStrategy;
        this.securityContextRepository = securityContextRepository;
        this.logoutHandler = logoutHandler;
        this.loginAttemptLimiter = loginAttemptLimiter;
    }

    @PostMapping("/login")
    @Operation(summary = "Log in and start a session")
    @ApiResponse(
            responseCode = "200",
            description = "Logged in. The session cookie is set.",
            content = @Content(schema = @Schema(implementation = CurrentUserResponse.class)))
    @ApiResponse(
            responseCode = "401",
            description = "Wrong e-mail or password. Does not say which.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "429",
            description = "Too many failed attempts. Retry-After says when to try again.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    ResponseEntity<?> login(
            @Valid @RequestBody LoginRequest login, HttpServletRequest request, HttpServletResponse response) {
        Optional<Duration> block = loginAttemptLimiter.remainingBlock(login.email());
        if (block.isPresent()) {
            return tooManyAttempts(block.get());
        }

        Authentication authentication;
        try {
            authentication = authenticationManager.authenticate(
                    UsernamePasswordAuthenticationToken.unauthenticated(login.email(), login.password()));
        } catch (AuthenticationException e) {
            loginAttemptLimiter.recordFailure(login.email());
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, LOGIN_FAILED));
        }
        loginAttemptLimiter.recordSuccess(login.email());

        // New session id and new CSRF token, so values an attacker may have planted before login are useless.
        sessionAuthenticationStrategy.onAuthentication(authentication, request, response);
        SecurityContext context = securityContextHolderStrategy.createEmptyContext();
        context.setAuthentication(authentication);
        securityContextHolderStrategy.setContext(context);
        securityContextRepository.saveContext(context, request, response);

        return ResponseEntity.ok(CurrentUserResponse.from((AuthenticatedUser) authentication.getPrincipal()));
    }

    @PostMapping("/logout")
    @Operation(summary = "Log out and end the session")
    @ApiResponse(responseCode = "204", description = "Logged out, or was not logged in.")
    ResponseEntity<Void> logout(HttpServletRequest request, HttpServletResponse response) {
        logoutHandler.logout(request, response, securityContextHolderStrategy.getContext().getAuthentication());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me")
    @Operation(summary = "The logged-in user")
    @ApiResponse(responseCode = "200", description = "The user and their roles.")
    @ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
    CurrentUserResponse me(@AuthenticationPrincipal AuthenticatedUser user) {
        return CurrentUserResponse.from(user);
    }

    private static ResponseEntity<ProblemDetail> tooManyAttempts(Duration remaining) {
        long seconds = Math.max(1, remaining.toSeconds());
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, String.valueOf(seconds))
                .body(ProblemDetail.forStatusAndDetail(
                        HttpStatus.TOO_MANY_REQUESTS, "Too many failed attempts. Try again later."));
    }
}
