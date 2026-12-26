package dk.harvestadmin.auth;

import java.security.SecureRandom;
import java.util.UUID;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The operator's emergency procedure for an administrator who has forgotten their password and
 * has no other administrator to reset it (#85). Run on the server with {@code --recover-admin}
 * (see {@link AdminPasswordRecoveryRunner} and {@code infra/README.md}), never over HTTP.
 *
 * <p>The administrator gets a random temporary password and must choose their own at the next
 * login, as after a reset by an administrator (US-AU-03). Nothing else about the user or the
 * organisation changes, with one exception: if the organisation has no active administrator at
 * all, the named user is made an active administrator, so the farm always has a way back.
 * While the organisation has an active administrator, only an active administrator can be
 * recovered, so the operator cannot undo an administrator's decision to deactivate or demote
 * someone.
 */
@Service
class AdminPasswordRecovery {

    /** Without look-alike characters (0/O, 1/l/I), because the operator passes it on by hand. */
    private static final String ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private static final int PASSWORD_LENGTH = 20;

    private final AppUserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final SecureRandom random = new SecureRandom();

    AdminPasswordRecovery(AppUserRepository users, PasswordEncoder passwordEncoder) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
    }

    /** What the recovery changed. The temporary password is shown to the operator once. */
    record Result(UUID userId, String temporaryPassword, boolean adminAccessRestored) {

        /** Keeps the password out of logs. */
        @Override
        public String toString() {
            return "Result[userId=" + userId + ", temporaryPassword=***, adminAccessRestored=" + adminAccessRestored
                    + "]";
        }
    }

    /**
     * Gives the user with this e-mail a new temporary password.
     *
     * @throws RecoveryRefusedException if there is no such user, or the user is not an active
     *     administrator while the organisation has one
     */
    @Transactional
    public Result recover(String email) {
        AppUser user = users.findByEmail(AppUser.normaliseEmail(email))
                .orElseThrow(() -> new RecoveryRefusedException("No user has the e-mail " + email));
        boolean restoreAdminAccess = !isActiveAdmin(user);
        if (restoreAdminAccess && users.existsActiveWithRole(user.getOrganisationId(), Role.ADMIN)) {
            throw new RecoveryRefusedException(email
                    + " is not an active administrator, and the organisation has one."
                    + " Ask that administrator to reset the password in the app instead.");
        }
        if (restoreAdminAccess) {
            user.restoreAdminAccess();
        }
        String temporaryPassword = generatePassword();
        user.resetPassword(passwordEncoder.encode(temporaryPassword));
        return new Result(user.getId(), temporaryPassword, restoreAdminAccess);
    }

    private static boolean isActiveAdmin(AppUser user) {
        return user.isActive() && user.getRoles().contains(Role.ADMIN);
    }

    private String generatePassword() {
        StringBuilder password = new StringBuilder(PASSWORD_LENGTH);
        for (int i = 0; i < PASSWORD_LENGTH; i++) {
            password.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
        }
        return password.toString();
    }

    /** The recovery was not done. The message tells the operator why and changes nothing. */
    static class RecoveryRefusedException extends RuntimeException {

        RecoveryRefusedException(String message) {
            super(message);
        }
    }
}
