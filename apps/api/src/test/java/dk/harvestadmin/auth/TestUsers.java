package dk.harvestadmin.auth;

import java.util.Set;
import java.util.UUID;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;

/** Creates fictional organisations and users directly in the database. */
@TestComponent
public class TestUsers {

    public static final String PASSWORD = "correct-horse-battery";

    private final AppUserRepository users;
    private final JdbcClient jdbc;
    private final PasswordEncoder passwordEncoder;

    TestUsers(AppUserRepository users, JdbcClient jdbc, PasswordEncoder passwordEncoder) {
        this.users = users;
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
    }

    /** The user as they are after login, for tests outside this package that call a service directly. */
    public static AuthenticatedUser authenticated(AppUser user) {
        return new AuthenticatedUser(user);
    }

    /** A new, active user with a unique e-mail and the password {@link #PASSWORD}. */
    public AppUser create(String name, Role... roles) {
        UUID organisationId = jdbc.sql("INSERT INTO organisation (name) VALUES ('Test Farm') RETURNING id")
                .query(UUID.class)
                .single();
        return createIn(organisationId, name, roles);
    }

    /** Like {@link #create}, but in an existing organisation. */
    public AppUser createIn(UUID organisationId, String name, Role... roles) {
        String email = "user-" + UUID.randomUUID() + "@example.com";
        return users.save(new AppUser(organisationId, name, email, passwordEncoder.encode(PASSWORD), Set.of(roles)));
    }

    /** As if an administrator had just given the user {@link #PASSWORD} as a temporary password. */
    public void requirePasswordChange(AppUser user) {
        jdbc.sql("UPDATE app_user SET must_change_password = true WHERE id = ?").param(user.getId()).update();
    }

    public void deactivate(AppUser user) {
        jdbc.sql("UPDATE app_user SET active = false WHERE id = ?").param(user.getId()).update();
    }
}
