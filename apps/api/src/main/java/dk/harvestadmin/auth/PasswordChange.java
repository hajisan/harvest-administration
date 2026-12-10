package dk.harvestadmin.auth;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A logged-in user replaces their own password (US-AU-03), e.g. the temporary one an administrator
 * gave them.
 *
 * <p>A wrong current password counts as a failed login in the {@link LoginAttemptLimiter}, so a
 * logged-in device cannot be used to guess the password faster than the login page allows.
 */
@Service
class PasswordChange {

    private final AppUserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final LoginAttemptLimiter loginAttemptLimiter;

    PasswordChange(AppUserRepository users, PasswordEncoder passwordEncoder, LoginAttemptLimiter loginAttemptLimiter) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.loginAttemptLimiter = loginAttemptLimiter;
    }

    /** Checks the current password and stores a hash of the new one. Returns the changed user. */
    @Transactional
    public AppUser change(AuthenticatedUser user, String currentPassword, String newPassword) {
        loginAttemptLimiter.remainingBlock(user.email()).ifPresent(remaining -> {
            throw new TooManyAttemptsException(remaining);
        });
        // The session belongs to a user who existed at login. If they have since been removed from
        // the database, there is nothing to change.
        AppUser stored = users.findById(user.id())
                .orElseThrow(() -> new IllegalStateException("The logged-in user no longer exists"));
        if (!passwordEncoder.matches(currentPassword, stored.getPasswordHash())) {
            loginAttemptLimiter.recordFailure(user.email());
            throw new WrongCurrentPasswordException();
        }
        loginAttemptLimiter.recordSuccess(user.email());
        if (newPassword.equals(currentPassword)) {
            throw new SamePasswordException();
        }
        stored.choosePassword(passwordEncoder.encode(newPassword));
        return stored;
    }
}
