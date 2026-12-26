package dk.harvestadmin.auth;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.logging.LogLevel;
import org.springframework.boot.logging.LoggingSystem;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;

/**
 * US-AU-03 AC3: passwords are never logged. Spring's web and security logging is turned up to
 * DEBUG, where request bodies are printed, so a password in a request would show up here.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ExtendWith(OutputCaptureExtension.class)
class PasswordLoggingIntegrationTests {

    /** Log levels are global, so they are set for this test only and not through the shared context. */
    private static final List<String> VERBOSE_LOGGERS = List.of("org.springframework.web", "org.springframework.security");

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private LoggingSystem loggingSystem;

    @BeforeEach
    void logRequestsAtDebugLevel() {
        VERBOSE_LOGGERS.forEach(logger -> loggingSystem.setLogLevel(logger, LogLevel.DEBUG));
    }

    @AfterEach
    void restoreLogLevels() {
        VERBOSE_LOGGERS.forEach(logger -> loggingSystem.setLogLevel(logger, null));
    }

    @Test
    void passwordsAreNotWrittenToTheLogDuringResetLoginAndChange(CapturedOutput output) throws Exception {
        AppUser admin = testUsers.create("Test Admin", Role.ADMIN);
        AppUser gardener = testUsers.createIn(admin.getOrganisationId(), "Gardener", Role.GARDENER);
        BrowserSession adminBrowser = new BrowserSession(port);
        adminBrowser.login(admin.getEmail(), TestUsers.PASSWORD);

        adminBrowser.put(
                "/api/v1/users/" + gardener.getId() + "/password", "{\"temporaryPassword\":\"logged-temporary\"}");
        BrowserSession gardenerBrowser = new BrowserSession(port);
        gardenerBrowser.login(gardener.getEmail(), "logged-temporary");
        gardenerBrowser.put(
                "/api/v1/auth/password", "{\"currentPassword\":\"logged-temporary\",\"newPassword\":\"logged-new-own\"}");

        // The DEBUG logging is on: the requests themselves were logged, only without passwords.
        assertThat(output).contains("ResetPasswordRequest[temporaryPassword=***]");
        assertThat(output).contains("ChangePasswordRequest[currentPassword=***, newPassword=***]");
        assertThat(output).doesNotContain("logged-temporary").doesNotContain("logged-new-own");
        assertThat(output).doesNotContain(TestUsers.PASSWORD);
    }
}
