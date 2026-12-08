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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Login, logout, the current user (US-AU-01, ADR-0006) and changing one's own password (US-AU-03).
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
    private final PasswordChange passwordChange;
    private final UserSessions sessions;
    private final SecurityContextHolderStrategy securityContextHolderStrategy =
            SecurityContextHolder.getContextHolderStrategy();

    AuthController(
            AuthenticationManager authenticationManager,
            SessionAuthenticationStrategy sessionAuthenticationStrategy,
            SecurityContextRepository securityContextRepository,
            LogoutHandler logoutHandler,
            LoginAttemptLimiter loginAttemptLimiter,
            PasswordChange passwordChange,
            UserSessions sessions) {
        this.authenticationManager = authenticationManager;
        this.sessionAuthenticationStrategy = sessionAuthenticationStrategy;
        this.securityContextRepository = securityContextRepository;
        this.logoutHandler = logoutHandler;
        this.loginAttemptLimiter = loginAttemptLimiter;
        this.passwordChange = passwordChange;
        this.sessions = sessions;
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

        startSession(authentication, request, response);
        return ResponseEntity.ok(CurrentUserResponse.from((AuthenticatedUser) authentication.getPrincipal()));
    }

    @PutMapping("/password")
    @Operation(
            summary = "Choose a new password",
            description = "Required after logging in with a temporary password: until then, every other endpoint "
                    + "except me and logout answers 403. Sessions on other devices are ended, and this one "
                    + "continues with a new session id and CSRF token.")
    @ApiResponse(
            responseCode = "200",
            description = "Changed. The user as they are now logged in.",
            content = @Content(schema = @Schema(implementation = CurrentUserResponse.class)))
    @ApiResponse(
            responseCode = "400",
            description = "A field is missing, the new password has the wrong length, or it equals the current one.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
    @ApiResponse(
            responseCode = "422",
            description = "The current password is wrong. Counts as a failed login.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "429",
            description = "Too many failed attempts. Retry-After says when to try again.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    ResponseEntity<?> changePassword(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Valid @RequestBody ChangePasswordRequest change,
            HttpServletRequest request,
            HttpServletResponse response) {
        AppUser changed;
        try {
            changed = passwordChange.change(user, change.currentPassword(), change.newPassword());
        } catch (TooManyAttemptsException e) {
            return tooManyAttempts(e.remaining());
        } catch (WrongCurrentPasswordException e) {
            return ResponseEntity.unprocessableContent()
                    .body(ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_CONTENT, e.getMessage()));
        } catch (SamePasswordException e) {
            return ResponseEntity.badRequest()
                    .body(ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage()));
        }

        // The session still holds the user as they logged in, with the temporary password flag and
        // therefore without roles. Replace it as at login, so the user continues without logging in again.
        AuthenticatedUser updated = new AuthenticatedUser(changed);
        updated.eraseCredentials();
        startSession(
                UsernamePasswordAuthenticationToken.authenticated(updated, null, updated.getAuthorities()),
                request,
                response);
        sessions.endOtherSessionsOf(updated.id(), request.getSession().getId());
        return ResponseEntity.ok(CurrentUserResponse.from(updated));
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

    /**
     * New session id and new CSRF token, so values an attacker may have planted before are useless,
     * and the user stored in the server-side session.
     */
    private void startSession(Authentication authentication, HttpServletRequest request, HttpServletResponse response) {
        sessionAuthenticationStrategy.onAuthentication(authentication, request, response);
        SecurityContext context = securityContextHolderStrategy.createEmptyContext();
        context.setAuthentication(authentication);
        securityContextHolderStrategy.setContext(context);
        securityContextRepository.saveContext(context, request, response);
    }

    private static ResponseEntity<ProblemDetail> tooManyAttempts(Duration remaining) {
        long seconds = Math.max(1, remaining.toSeconds());
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, String.valueOf(seconds))
                .body(ProblemDetail.forStatusAndDetail(
                        HttpStatus.TOO_MANY_REQUESTS, "Too many failed attempts. Try again later."));
    }
}
