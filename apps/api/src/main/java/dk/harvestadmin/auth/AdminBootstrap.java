package dk.harvestadmin.auth;

import java.util.EnumSet;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Creates the first organisation and an administrator, so someone can log in before user
 * administration exists (US-AU-02) and on a fresh production database.
 *
 * <p>Does nothing if any user exists or the settings are missing. The password is hashed and never
 * logged.
 *
 * <p>The password is temporary (US-AU-06): it sits in the environment, where more people and
 * systems can read it than a password the administrator chose. So the administrator must choose
 * their own at the first login, as a user created by an administrator must (US-AU-03). After that
 * the bootstrap password no longer works, even if the variable is still set, because this only
 * runs while no users exist.
 */
@Component
@EnableConfigurationProperties(BootstrapAdminProperties.class)
class AdminBootstrap implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminBootstrap.class);

    private final BootstrapAdminProperties properties;
    private final AppUserRepository users;
    private final JdbcClient jdbc;
    private final PasswordEncoder passwordEncoder;

    AdminBootstrap(
            BootstrapAdminProperties properties,
            AppUserRepository users,
            JdbcClient jdbc,
            PasswordEncoder passwordEncoder) {
        this.properties = properties;
        this.users = users;
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!properties.isComplete() || users.count() > 0) {
            return;
        }
        // Organisation has no entity yet. It gets one with the first story that manages it.
        UUID organisationId = jdbc.sql("INSERT INTO organisation (name) VALUES (?) RETURNING id")
                .param(properties.organisationName())
                .query(UUID.class)
                .single();
        AppUser admin = users.save(AppUser.withTemporaryPassword(
                organisationId,
                properties.adminName(),
                properties.adminEmail(),
                passwordEncoder.encode(properties.adminPassword()),
                EnumSet.of(Role.GARDENER, Role.ADMIN)));
        log.info("Created the first organisation and administrator {}", admin.getEmail());
    }
}
