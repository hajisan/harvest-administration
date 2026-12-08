package dk.harvestadmin.auth;

import java.io.Serial;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.security.core.CredentialsContainer;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

/**
 * The logged-in user as Spring Security sees it. It is stored in the server-side session, so it
 * carries what later requests need (id, organisation, roles) without a database lookup.
 *
 * <p>A user with a temporary password gets no authorities, so every role check in the API (URL
 * rules and {@code @PreAuthorize}) refuses them until they have chosen their own password
 * (US-AU-03). Their roles are still known, so the web app can show where they will land.
 */
public final class AuthenticatedUser implements UserDetails, CredentialsContainer {

    @Serial
    private static final long serialVersionUID = 1L;

    private final UUID id;
    private final UUID organisationId;
    private final String name;
    private final String email;
    private final boolean active;
    private final boolean mustChangePassword;
    private final Set<Role> roles;

    /** Only needed while the password is checked. Erased afterwards, so it never sits in the session. */
    private String passwordHash;

    AuthenticatedUser(AppUser user) {
        this.id = user.getId();
        this.organisationId = user.getOrganisationId();
        this.name = user.getName();
        this.email = user.getEmail();
        this.active = user.isActive();
        this.mustChangePassword = user.isMustChangePassword();
        this.roles = user.getRoles();
        this.passwordHash = user.getPasswordHash();
    }

    public UUID id() {
        return id;
    }

    public UUID organisationId() {
        return organisationId;
    }

    public String name() {
        return name;
    }

    public String email() {
        return email;
    }

    public Set<Role> roles() {
        return roles;
    }

    /** The user logged in with a temporary password and must choose their own before continuing. */
    public boolean mustChangePassword() {
        return mustChangePassword;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        if (mustChangePassword) {
            return List.of();
        }
        return roles.stream().map(role -> new SimpleGrantedAuthority(role.authority())).toList();
    }

    @Override
    public String getPassword() {
        return passwordHash;
    }

    @Override
    public String getUsername() {
        return email;
    }

    @Override
    public boolean isEnabled() {
        return active;
    }

    @Override
    public void eraseCredentials() {
        passwordHash = null;
    }

    /**
     * The same person is the same user, whatever was loaded at login. The session registry keys
     * sessions by user, so all of a user's logins end up under one key.
     */
    @Override
    public boolean equals(Object other) {
        return other instanceof AuthenticatedUser user && id.equals(user.id);
    }

    @Override
    public int hashCode() {
        return id.hashCode();
    }
}
