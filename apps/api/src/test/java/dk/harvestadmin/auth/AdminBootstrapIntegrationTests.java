package dk.harvestadmin.auth;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestcontainersConfiguration;
import java.net.http.HttpResponse;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * The first administrator created from the {@code BOOTSTRAP_*} variables (US-AU-06). Against the
 * running application and a real PostgreSQL database.
 */
@Import(AdminBootstrapIntegrationTests.EmptyDatabase.class)
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "harvest.bootstrap.organisation-name=Example Farm",
            "harvest.bootstrap.admin-name=First Admin",
            "harvest.bootstrap.admin-email=Admin@Example.com",
            "harvest.bootstrap.admin-password=" + AdminBootstrapIntegrationTests.BOOTSTRAP_PASSWORD
        })
class AdminBootstrapIntegrationTests {

    /**
     * Its own database: every test deletes all users and organisations, which the shared database of
     * the other integration tests must keep.
     */
    @TestConfiguration(proxyBeanMethods = false)
    static class EmptyDatabase {

        @Bean
        @ServiceConnection
        PostgreSQLContainer postgresContainer() {
            return new PostgreSQLContainer(TestcontainersConfiguration.POSTGRES_IMAGE);
        }
    }

    static final String BOOTSTRAP_PASSWORD = "first-admin-password";
    private static final String EMAIL = "admin@example.com";
    private static final String OWN_PASSWORD = "my-own-admin-password";
    private static final String ME = "/api/v1/auth/me";
    private static final String PASSWORD = "/api/v1/auth/password";
    private static final String USERS = "/api/v1/users";

    @LocalServerPort
    private int port;

    @Autowired
    private AppUserRepository users;

    @Autowired
    private AdminBootstrap bootstrap;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JdbcClient jdbc;

    /** Every test starts from a fresh database, as on the first start of a new installation. */
    @BeforeEach
    void startFromEmptyDatabase() {
        jdbc.sql("DELETE FROM app_user").update();
        jdbc.sql("DELETE FROM organisation").update();
        bootstrap.run(null);
    }

    @Test
    void createsFirstAdminWithHashedPasswordWhenNoUsersExist() {
        AppUser admin = users.findByEmail(EMAIL).orElseThrow();

        assertThat(admin.getRoles()).isEqualTo(Set.of(Role.GARDENER, Role.ADMIN));
        assertThat(admin.getPasswordHash()).startsWith("{bcrypt}").doesNotContain(BOOTSTRAP_PASSWORD);
        assertThat(passwordEncoder.matches(BOOTSTRAP_PASSWORD, admin.getPasswordHash())).isTrue();
    }

    @Test
    void doesNothingWhenUsersAlreadyExist() {
        long before = users.count();

        bootstrap.run(null);

        assertThat(users.count()).isEqualTo(before);
    }

    @Test
    void firstAdminMustChooseOwnPasswordAtFirstLogin() throws Exception {
        assertThat(users.findByEmail(EMAIL).orElseThrow().isMustChangePassword()).isTrue();

        BrowserSession browser = new BrowserSession(port);
        HttpResponse<String> login = browser.login(EMAIL, BOOTSTRAP_PASSWORD);

        assertThat(login.statusCode()).isEqualTo(200);
        assertThat(login.body()).contains("\"mustChangePassword\":true");
        assertThat(browser.get(ME).statusCode()).isEqualTo(200);
        assertThat(browser.get(USERS).statusCode()).isEqualTo(403);
    }

    @Test
    void firstAdminGetsAdminAccessAfterChoosingOwnPassword() throws Exception {
        BrowserSession browser = new BrowserSession(port);
        browser.login(EMAIL, BOOTSTRAP_PASSWORD);

        HttpResponse<String> changed = browser.put(PASSWORD, changeJson(BOOTSTRAP_PASSWORD, OWN_PASSWORD));

        assertThat(changed.statusCode()).isEqualTo(200);
        assertThat(changed.body()).contains("\"mustChangePassword\":false");
        assertThat(browser.get(USERS).statusCode()).isEqualTo(200);
    }

    @Test
    void bootstrapPasswordIsRejectedAfterAdminChoseOwnPassword() throws Exception {
        BrowserSession browser = new BrowserSession(port);
        browser.login(EMAIL, BOOTSTRAP_PASSWORD);
        browser.put(PASSWORD, changeJson(BOOTSTRAP_PASSWORD, OWN_PASSWORD));

        // As on a restart with the BOOTSTRAP_* variables still set.
        bootstrap.run(null);

        assertThat(new BrowserSession(port).login(EMAIL, BOOTSTRAP_PASSWORD).statusCode())
                .isEqualTo(401);
        HttpResponse<String> withOwn = new BrowserSession(port).login(EMAIL, OWN_PASSWORD);
        assertThat(withOwn.statusCode()).isEqualTo(200);
        assertThat(withOwn.body()).contains("\"mustChangePassword\":false");
    }

    private static String changeJson(String currentPassword, String newPassword) {
        return "{\"currentPassword\":\"" + currentPassword + "\",\"newPassword\":\"" + newPassword + "\"}";
    }
}
