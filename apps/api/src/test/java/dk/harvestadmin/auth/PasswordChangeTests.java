package dk.harvestadmin.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import dk.harvestadmin.users.ResetPasswordRequest;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

/** Business rules of choosing a new password (US-AU-03), without Spring or a database. */
class PasswordChangeTests {

    private final AppUserRepository users = mock(AppUserRepository.class);
    private final PasswordEncoder passwordEncoder = mock(PasswordEncoder.class);
    private final LoginAttemptLimiter limiter =
            new LoginAttemptLimiter(Clock.fixed(Instant.parse("2026-12-08T10:00:00Z"), ZoneOffset.UTC));
    private final PasswordChange passwordChange = new PasswordChange(users, passwordEncoder, limiter);

    private AppUser stored;
    private AuthenticatedUser loggedIn;

    @BeforeEach
    void setUp() {
        when(passwordEncoder.encode(any())).thenAnswer(call -> "{test}" + call.getArgument(0));
        when(passwordEncoder.matches(any(), any()))
                .thenAnswer(call -> ("{test}" + call.getArgument(0)).equals(call.getArgument(1)));
        stored = new AppUser(UUID.randomUUID(), "Test Gardener", "gardener@example.com", "{test}temporary-pw",
                Set.of(Role.GARDENER));
        ReflectionTestUtils.setField(stored, "id", UUID.randomUUID());
        stored.resetPassword("{test}temporary-pw");
        when(users.findById(stored.getId())).thenReturn(Optional.of(stored));
        loggedIn = new AuthenticatedUser(stored);
    }

    /** US-AU-03 AC2 and AC3. */
    @Test
    void choosingNewPasswordStoresItsHashAndEndsTheTemporaryPassword() {
        AppUser changed = passwordChange.change(loggedIn, "temporary-pw", "my-own-password");

        assertThat(changed.getPasswordHash()).isEqualTo("{test}my-own-password");
        assertThat(changed.isMustChangePassword()).isFalse();
    }

    @Test
    void wrongCurrentPasswordIsRefusedAndNothingChanges() {
        assertThatThrownBy(() -> passwordChange.change(loggedIn, "guess", "my-own-password"))
                .isInstanceOf(WrongCurrentPasswordException.class);

        assertThat(stored.getPasswordHash()).isEqualTo("{test}temporary-pw");
        assertThat(stored.isMustChangePassword()).isTrue();
    }

    @Test
    void newPasswordMustDifferFromTheTemporaryOne() {
        assertThatThrownBy(() -> passwordChange.change(loggedIn, "temporary-pw", "temporary-pw"))
                .isInstanceOf(SamePasswordException.class);

        assertThat(stored.isMustChangePassword()).isTrue();
    }

    @Test
    void wrongCurrentPasswordsCountAsFailedLoginsAndBlockFurtherAttempts() {
        for (int i = 0; i < LoginAttemptLimiter.MAX_FAILED_ATTEMPTS; i++) {
            assertThatThrownBy(() -> passwordChange.change(loggedIn, "guess", "my-own-password"))
                    .isInstanceOf(WrongCurrentPasswordException.class);
        }

        assertThatThrownBy(() -> passwordChange.change(loggedIn, "temporary-pw", "my-own-password"))
                .isInstanceOf(TooManyAttemptsException.class);
        assertThat(limiter.remainingBlock(stored.getEmail())).isPresent();
        assertThat(stored.isMustChangePassword()).isTrue();
    }

    /** US-AU-03 AC2: the session of a user with a temporary password grants no role. */
    @Test
    void userWithTemporaryPasswordHasRolesButNoAuthoritiesUntilPasswordIsChosen() {
        assertThat(loggedIn.mustChangePassword()).isTrue();
        assertThat(loggedIn.roles()).containsExactly(Role.GARDENER);
        assertThat(loggedIn.getAuthorities()).isEmpty();

        AuthenticatedUser afterChange = new AuthenticatedUser(
                passwordChange.change(loggedIn, "temporary-pw", "my-own-password"));

        assertThat(afterChange.mustChangePassword()).isFalse();
        assertThat(afterChange.getAuthorities()).extracting(Object::toString).containsExactly("ROLE_GARDENER");
    }

    /** US-AU-03 AC3: requests are printed in debug logs and error messages, passwords must not be. */
    @Test
    void passwordRequestsNeverPrintThePasswords() {
        assertThat(new ResetPasswordRequest("temporary-secret").toString()).doesNotContain("temporary-secret");
        assertThat(new ChangePasswordRequest("current-secret", "new-secret").toString())
                .doesNotContain("current-secret")
                .doesNotContain("new-secret");
    }
}
