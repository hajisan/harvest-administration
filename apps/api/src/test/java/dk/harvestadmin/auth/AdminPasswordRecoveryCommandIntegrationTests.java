package dk.harvestadmin.auth;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestcontainersConfiguration;
import java.util.Map;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.ApplicationContext;
import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;
import org.springframework.test.context.ContextConfiguration;

/**
 * The {@code --recover-admin} command as the operator starts it (#85): the whole application,
 * started without a web server, with the option on the command line or only in the environment.
 */
class AdminPasswordRecoveryCommandIntegrationTests {

    private static final String UNKNOWN_EMAIL = "nobody-recover@example.com";

    /** Started like {@code docker compose run --rm api --recover-admin=<e-mail>}. */
    @Nested
    @Import(TestcontainersConfiguration.class)
    @SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE, args = "--recover-admin=" + UNKNOWN_EMAIL)
    class WithTheCommandLineOption {

        @Autowired
        private ApplicationContext context;

        @Autowired
        private AdminPasswordRecoveryRunner runner;

        @Test
        void theApplicationStartsWithoutAWebServer() {
            assertThat(context).isNotInstanceOf(WebServerApplicationContext.class);
        }

        @Test
        void theRunnerReadsTheEmailFromTheCommandLine() {
            // The e-mail has no user, so the runner refused: it did act on the option.
            assertThat(runner.getExitCode()).isEqualTo(AdminPasswordRecoveryRunner.REFUSED);
        }
    }

    /**
     * A {@code RECOVER_ADMIN} variable, e.g. left in a {@code .env} file. Spring would map it to the
     * property {@code recover-admin}, but the runner only reads the command line.
     */
    @Nested
    @Import({TestcontainersConfiguration.class, TestUsers.class})
    @SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
    @ContextConfiguration(initializers = RecoverAdminEnvironmentVariable.class)
    class WithOnlyAnEnvironmentVariable {

        @Autowired
        private ConfigurableApplicationContext context;

        @Autowired
        private AdminPasswordRecoveryRunner runner;

        @Autowired
        private TestUsers testUsers;

        @Autowired
        private AppUserRepository users;

        @Test
        void aRecoverAdminEnvironmentVariableTriggersNothing() {
            assertThat(context.getEnvironment().getProperty("recover-admin")).isEqualTo(UNKNOWN_EMAIL);
            // Had the runner read the variable, it would have refused the unknown e-mail at start-up.
            assertThat(runner.getExitCode()).isZero();

            AppUser admin = testUsers.create("Only Admin", Role.ADMIN);
            String hashBefore = admin.getPasswordHash();
            runner.run(new DefaultApplicationArguments());

            AppUser after = users.findById(admin.getId()).orElseThrow();
            assertThat(after.getPasswordHash()).isEqualTo(hashBefore);
            assertThat(after.isMustChangePassword()).isFalse();
            assertThat(runner.getExitCode()).isZero();
        }
    }

    /** Adds {@code RECOVER_ADMIN} as an environment variable, the way the JVM's own are added. */
    static class RecoverAdminEnvironmentVariable
            implements ApplicationContextInitializer<ConfigurableApplicationContext> {

        @Override
        public void initialize(ConfigurableApplicationContext context) {
            context.getEnvironment()
                    .getPropertySources()
                    .addAfter(
                            StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME,
                            new SystemEnvironmentPropertySource(
                                    "testEnvironment", Map.of("RECOVER_ADMIN", UNKNOWN_EMAIL)));
        }
    }
}
