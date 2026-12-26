package dk.harvestadmin.users;

import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.AppUserRepository;
import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.UserSessions;
import dk.harvestadmin.customers.CustomerService;
import dk.harvestadmin.organisation.OrganisationService;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Administrators create users, give them roles, deactivate them (US-AU-02, ADR-0006) and reset
 * their passwords (US-AU-03).
 *
 * <p>Every method requires {@code ADMIN} and only sees users in the administrator's own
 * organisation (ADR-0005). Users are never deleted, so history recorded by them stays intact.
 *
 * <p>Deactivating a user, changing their roles or resetting their password ends the user's
 * sessions, because the session holds the roles and status from login, and a forgotten password
 * may mean a lost device. The user is logged out on their next request.
 *
 * <p>The organisation always keeps at least one administrator who can act (#91). Deactivating a
 * user or removing their {@code ADMIN} role locks the organisation first and checks the rule after
 * the lock, so two administrators who remove each other at the same moment cannot both succeed.
 */
@Service
@PreAuthorize("hasRole('ADMIN')")
class UserService {

    private final AppUserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final UserSessions sessions;
    private final CustomerService customers;
    private final OrganisationService organisations;

    UserService(
            AppUserRepository users,
            PasswordEncoder passwordEncoder,
            UserSessions sessions,
            CustomerService customers,
            OrganisationService organisations) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.sessions = sessions;
        this.customers = customers;
        this.organisations = organisations;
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
        AppUser user = roles.contains(Role.ADMIN)
                ? findInOrganisation(admin, userId)
                : findLockedKeepingAnAdmin(admin, userId);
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
        AppUser user = active ? findInOrganisation(admin, userId) : findLockedKeepingAnAdmin(admin, userId);
        if (active) {
            user.reactivate();
        } else {
            user.deactivate();
            sessions.endAllSessionsOf(userId);
        }
        return user;
    }

    /**
     * Gives the user a new temporary password. The old one stops working, the user's sessions end,
     * and the user must choose their own password at the next login.
     */
    @Transactional
    public AppUser resetPassword(AuthenticatedUser admin, UUID userId, String temporaryPassword) {
        if (admin.id().equals(userId)) {
            throw new OwnAdminAccessException("You cannot reset your own password");
        }
        AppUser user = findInOrganisation(admin, userId);
        user.resetPassword(passwordEncoder.encode(temporaryPassword));
        sessions.endAllSessionsOf(userId);
        return user;
    }

    /**
     * Links a {@code KITCHEN} user to the customer they order for, or removes the link with
     * {@code null} (US-MD-02). The customer must be in the administrator's organisation and not
     * archived. The link is not part of the session yet, so the user's sessions are kept.
     */
    @Transactional
    public AppUser linkToCustomer(AuthenticatedUser admin, UUID userId, UUID customerId) {
        AppUser user = findInOrganisation(admin, userId);
        if (customerId != null) {
            customers.requireChoosable(admin, customerId);
        }
        user.linkToCustomer(customerId);
        return user;
    }

    /**
     * Finds a user who is about to lose administrator access, under the organisation's lock. The
     * user is read after the lock, so a change another administrator just committed is seen.
     *
     * @throws LastActiveAdminException if the user is the organisation's last administrator who
     *     can act
     */
    private AppUser findLockedKeepingAnAdmin(AuthenticatedUser admin, UUID userId) {
        organisations.lockForUserChanges(admin);
        AppUser user = findInOrganisation(admin, userId);
        if (user.canActAsAdmin() && !users.existsOtherAdminWhoCanAct(admin.organisationId(), userId)) {
            throw new LastActiveAdminException();
        }
        return user;
    }

    private AppUser findInOrganisation(AuthenticatedUser admin, UUID userId) {
        return users.findByIdAndOrganisationId(userId, admin.organisationId()).orElseThrow(UserNotFoundException::new);
    }
}
