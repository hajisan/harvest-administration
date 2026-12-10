package dk.harvestadmin.auth;

import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import java.util.EnumSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/** A person who can log in. Belongs to one organisation (ADR-0005). */
@Entity
@Table(name = "app_user")
public class AppUser extends OrganisationOwnedEntity {

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private String email;

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Column(name = "must_change_password", nullable = false)
    private boolean mustChangePassword;

    @Column(nullable = false)
    private boolean active = true;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "user_role", joinColumns = @JoinColumn(name = "user_id"))
    @Column(name = "role", nullable = false)
    @Enumerated(EnumType.STRING)
    private Set<Role> roles = EnumSet.noneOf(Role.class);

    protected AppUser() {
        // For JPA.
    }

    public AppUser(UUID organisationId, String name, String email, String passwordHash, Set<Role> roles) {
        super(organisationId);
        this.name = name;
        this.email = normaliseEmail(email);
        this.passwordHash = passwordHash;
        this.roles = EnumSet.copyOf(roles);
    }

    /**
     * A user created by an administrator. The password is temporary: the administrator knows it,
     * so the user must choose a new one before they can do anything else (US-AU-03).
     */
    public static AppUser withTemporaryPassword(
            UUID organisationId, String name, String email, String passwordHash, Set<Role> roles) {
        AppUser user = new AppUser(organisationId, name.strip(), email, passwordHash, roles);
        user.mustChangePassword = true;
        return user;
    }

    /** E-mails are compared without regard to case or surrounding spaces. */
    public static String normaliseEmail(String email) {
        return email.strip().toLowerCase(Locale.ROOT);
    }

    public String getName() {
        return name;
    }

    public String getEmail() {
        return email;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public boolean isMustChangePassword() {
        return mustChangePassword;
    }

    public boolean isActive() {
        return active;
    }

    public Set<Role> getRoles() {
        return Set.copyOf(roles);
    }

    public void changeRoles(Set<Role> newRoles) {
        roles.clear();
        roles.addAll(newRoles);
    }

    /** The user can no longer log in. The row is kept, so their history still points to them. */
    public void deactivate() {
        active = false;
    }

    public void reactivate() {
        active = true;
    }

    /**
     * An administrator sets a new temporary password (US-AU-03). The old one stops working at once,
     * and the user must choose their own at the next login, because the administrator knows this one.
     */
    public void resetPassword(String temporaryPasswordHash) {
        passwordHash = temporaryPasswordHash;
        mustChangePassword = true;
    }

    /**
     * Makes the user an active administrator again, without touching their other roles. Only for
     * the operator's recovery when the organisation has no active administrator left (#85).
     */
    void restoreAdminAccess() {
        active = true;
        roles.add(Role.ADMIN);
    }

    /** The user has chosen their own password, so it is no longer temporary. */
    void choosePassword(String newPasswordHash) {
        passwordHash = newPasswordHash;
        mustChangePassword = false;
    }
}
