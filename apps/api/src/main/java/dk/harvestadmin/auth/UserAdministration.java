package dk.harvestadmin.auth;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Administrators create users, give them roles and deactivate them (US-AU-02, ADR-0006).
 *
 * <p>Every method requires {@code ADMIN} and only sees users in the administrator's own
 * organisation (ADR-0005). Users are never deleted, so history recorded by them stays intact.
 *
 * <p>Deactivating a user or changing their roles ends the user's sessions, because the session
 * holds the roles and status from login. The user is logged out on their next request.
 */
@Service
@PreAuthorize("hasRole('ADMIN')")
class UserAdministration {

    private final AppUserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final UserSessions sessions;

    UserAdministration(AppUserRepository users, PasswordEncoder passwordEncoder, UserSessions sessions) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.sessions = sessions;
    }

    @Transactional(readOnly = true)
    public List<AppUser> list(AuthenticatedUser admin) {
        return users.findByOrganisationIdOrderByNameAscEmailAsc(admin.organisationId());
    }

    /** Creates an active user in the administrator's organisation with a temporary password. */
    @Transactional
    public AppUser create(
            AuthenticatedUser admin, String name, String email, String temporaryPassword, Set<Role> roles) {
        if (users.findByEmail(AppUser.normaliseEmail(email)).isPresent()) {
            throw new EmailAlreadyInUseException();
        }
        AppUser user = AppUser.withTemporaryPassword(
                admin.organisationId(), name, email, passwordEncoder.encode(temporaryPassword), roles);
        try {
            return users.saveAndFlush(user);
        } catch (DataIntegrityViolationException e) {
            // Two administrators created the same e-mail at the same moment: the unique index decides.
            throw new EmailAlreadyInUseException();
        }
    }

    /** Replaces the user's roles. If they change, the user must log in again, also an admin changing their own. */
    @Transactional
    public AppUser changeRoles(AuthenticatedUser admin, UUID userId, Set<Role> roles) {
        if (admin.id().equals(userId) && !roles.contains(Role.ADMIN)) {
            throw new OwnAdminAccessException("You cannot remove your own admin role");
        }
        AppUser user = findInOrganisation(admin, userId);
        if (!user.getRoles().equals(roles)) {
            user.changeRoles(roles);
            sessions.endAllSessionsOf(userId);
        }
        return user;
    }

    /** Deactivates or reactivates a user. A deactivated user cannot log in, but is kept. */
    @Transactional
    public AppUser changeActive(AuthenticatedUser admin, UUID userId, boolean active) {
        if (admin.id().equals(userId) && !active) {
            throw new OwnAdminAccessException("You cannot deactivate yourself");
        }
        AppUser user = findInOrganisation(admin, userId);
        if (active) {
            user.reactivate();
        } else {
            user.deactivate();
            sessions.endAllSessionsOf(userId);
        }
        return user;
    }

    private AppUser findInOrganisation(AuthenticatedUser admin, UUID userId) {
        return users.findByIdAndOrganisationId(userId, admin.organisationId()).orElseThrow(UserNotFoundException::new);
    }
}
