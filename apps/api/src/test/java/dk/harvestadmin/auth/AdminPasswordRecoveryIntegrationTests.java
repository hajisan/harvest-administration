package dk.harvestadmin.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AdminPasswordRecovery.RecoveryRefusedException;
import dk.harvestadmin.auth.AdminPasswordRecovery.Result;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The operator's recovery of an administrator who forgot their password (#85), against the
 * running application and a real PostgreSQL database. Logins go through the API like the web app.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ExtendWith(OutputCaptureExtension.class)
class AdminPasswordRecoveryIntegrationTests {

    private static final String PASSWORD = "/api/v1/auth/password";
    private static final String USERS = "/api/v1/users";

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private AdminPasswordRecovery recovery;

    @Autowired
    private AppUserRepository users;

    @Autowired
    private JdbcClient jdbc;

    @Test
    void recoveryGivesTheOnlyAdministratorATemporaryPasswordThatMustBeChangedAtNextLogin() throws Exception {
        AppUser admin = testUsers.create("Only Admin", Role.GARDENER, Role.ADMIN);

        Result result = recovery.recover(admin.getEmail());

        assertThat(new BrowserSession(port).login(admin.getEmail(), TestUsers.PASSWORD).statusCode())
                .isEqualTo(401);
        BrowserSession browser = new BrowserSession(port);
        HttpResponse<String> login = browser.login(admin.getEmail(), result.temporaryPassword());
        assertThat(login.statusCode()).isEqualTo(200);
        assertThat(login.body()).contains("\"mustChangePassword\":true");
        assertThat(browser.get(USERS).statusCode()).isEqualTo(403);
    }

    @Test
    void recoveredAdministratorGetsAdminAccessAfterChoosingOwnPassword() throws Exception {
        AppUser admin = testUsers.create("Only Admin", Role.ADMIN);
        String temporaryPassword = recovery.recover(admin.getEmail()).temporaryPassword();
        BrowserSession browser = new BrowserSession(port);
        browser.login(admin.getEmail(), temporaryPassword);

        HttpResponse<String> changed = browser.put(
                PASSWORD,
                "{\"currentPassword\":\"" + temporaryPassword + "\",\"newPassword\":\"recovered-own-password\"}");

        assertThat(changed.statusCode()).isEqualTo(200);
        assertThat(browser.get(USERS).statusCode()).isEqualTo(200);
    }

    @Test
    void recoveryKeepsAllOtherData() {
        AppUser admin = testUsers.create("Only Admin", Role.GARDENER, Role.ADMIN);
        AppUser gardener = testUsers.createIn(admin.getOrganisationId(), "Gardener", Role.GARDENER);
        Map<String, Object> organisationBefore = organisationRow(admin.getOrganisationId());
        String gardenerHashBefore = users.findById(gardener.getId()).orElseThrow().getPasswordHash();

        recovery.recover(admin.getEmail());

        AppUser recovered = users.findById(admin.getId()).orElseThrow();
        assertThat(recovered.getName()).isEqualTo(admin.getName());
        assertThat(recovered.getEmail()).isEqualTo(admin.getEmail());
        assertThat(recovered.getOrganisationId()).isEqualTo(admin.getOrganisationId());
        assertThat(recovered.getRoles()).isEqualTo(Set.of(Role.GARDENER, Role.ADMIN));
        assertThat(recovered.isActive()).isTrue();
        AppUser gardenerAfter = users.findById(gardener.getId()).orElseThrow();
        assertThat(gardenerAfter.getPasswordHash()).isEqualTo(gardenerHashBefore);
        assertThat(gardenerAfter.isMustChangePassword()).isFalse();
        assertThat(organisationRow(admin.getOrganisationId())).isEqualTo(organisationBefore);
    }

    @Test
    void recoveryGivesADifferentRandomPasswordEachTime() {
        AppUser admin = testUsers.create("Only Admin", Role.ADMIN);

        String first = recovery.recover(admin.getEmail()).temporaryPassword();
        String second = recovery.recover(admin.getEmail()).temporaryPassword();

        assertThat(first).hasSize(20).isNotEqualTo(second);
    }

    @Test
    void recoveryFindsTheUserRegardlessOfCaseAndSpaces() {
        AppUser admin = testUsers.create("Only Admin", Role.ADMIN);

        Result result = recovery.recover("  " + admin.getEmail().toUpperCase() + " ");

        assertThat(result.userId()).isEqualTo(admin.getId());
    }

    @Test
    void recoveryRefusesAnUnknownEmail() {
        assertThatThrownBy(() -> recovery.recover("nobody-" + UUID.randomUUID() + "@example.com"))
                .isInstanceOf(RecoveryRefusedException.class);
    }

    @Test
    void recoveryRefusesAUserWithoutTheAdminRoleWhileTheOrganisationHasAnActiveAdministrator() throws Exception {
        AppUser admin = testUsers.create("Admin", Role.ADMIN);
        AppUser gardener = testUsers.createIn(admin.getOrganisationId(), "Gardener", Role.GARDENER);

        assertThatThrownBy(() -> recovery.recover(gardener.getEmail())).isInstanceOf(RecoveryRefusedException.class);

        assertThat(users.findById(gardener.getId()).orElseThrow().getRoles()).isEqualTo(Set.of(Role.GARDENER));
        assertThat(new BrowserSession(port).login(gardener.getEmail(), TestUsers.PASSWORD).statusCode())
                .isEqualTo(200);
    }

    @Test
    void recoveryRefusesAnInactiveAdministratorWhileTheOrganisationHasAnActiveAdministrator() {
        AppUser admin = testUsers.create("Admin", Role.ADMIN);
        AppUser deactivated = testUsers.createIn(admin.getOrganisationId(), "Deactivated Admin", Role.ADMIN);
        testUsers.deactivate(deactivated);

        assertThatThrownBy(() -> recovery.recover(deactivated.getEmail()))
                .isInstanceOf(RecoveryRefusedException.class);

        assertThat(users.findById(deactivated.getId()).orElseThrow().isActive()).isFalse();
    }

    /** Two administrators who deactivated each other at the same moment: nobody can let them back in. */
    @Test
    void recoveryReactivatesAnAdministratorWhenTheOrganisationHasNoActiveAdministrator() throws Exception {
        AppUser first = testUsers.create("First Admin", Role.GARDENER, Role.ADMIN);
        AppUser second = testUsers.createIn(first.getOrganisationId(), "Second Admin", Role.ADMIN);
        testUsers.deactivate(first);
        testUsers.deactivate(second);

        Result result = recovery.recover(first.getEmail());

        assertThat(result.adminAccessRestored()).isTrue();
        AppUser recovered = users.findById(first.getId()).orElseThrow();
        assertThat(recovered.isActive()).isTrue();
        assertThat(recovered.getRoles()).isEqualTo(Set.of(Role.GARDENER, Role.ADMIN));
        assertThat(users.findById(second.getId()).orElseThrow().isActive()).isFalse();
        HttpResponse<String> login = new BrowserSession(port).login(first.getEmail(), result.temporaryPassword());
        assertThat(login.statusCode()).isEqualTo(200);
        assertThat(login.body()).contains("\"mustChangePassword\":true");
    }

    /** Two administrators who removed each other's admin role at the same moment. */
    @Test
    void recoveryGivesTheAdminRoleBackWhenTheOrganisationHasNoAdministrator() {
        AppUser formerAdmin = testUsers.create("Former Admin", Role.GARDENER);

        Result result = recovery.recover(formerAdmin.getEmail());

        assertThat(result.adminAccessRestored()).isTrue();
        assertThat(users.findById(formerAdmin.getId()).orElseThrow().getRoles())
                .isEqualTo(Set.of(Role.GARDENER, Role.ADMIN));
    }

    @Test
    void anActiveAdministratorInAnotherOrganisationDoesNotBlockRecovery() {
        testUsers.create("Admin Elsewhere", Role.ADMIN);
        AppUser deactivatedAdmin = testUsers.create("Deactivated Admin", Role.ADMIN);
        testUsers.deactivate(deactivatedAdmin);

        Result result = recovery.recover(deactivatedAdmin.getEmail());

        assertThat(result.adminAccessRestored()).isTrue();
        assertThat(users.findById(deactivatedAdmin.getId()).orElseThrow().isActive()).isTrue();
    }

    @Test
    void recoveryNeverLogsTheTemporaryPassword(CapturedOutput log) {
        AppUser admin = testUsers.create("Only Admin", Role.ADMIN);
        ByteArrayOutputStream terminal = new ByteArrayOutputStream();
        PrintStream terminalStream = new PrintStream(terminal, true, StandardCharsets.UTF_8);
        AdminPasswordRecoveryRunner runner = new AdminPasswordRecoveryRunner(recovery, terminalStream, terminalStream);

        runner.run(new DefaultApplicationArguments("--recover-admin=" + admin.getEmail()));

        String temporaryPassword = terminal.toString(StandardCharsets.UTF_8)
                .lines()
                .filter(line -> line.startsWith("Temporary password: "))
                .map(line -> line.substring("Temporary password: ".length()))
                .findFirst()
                .orElseThrow();
        assertThat(log).contains("Administrator password recovered for user id " + admin.getId());
        assertThat(log).doesNotContain(temporaryPassword);
    }

    private Map<String, Object> organisationRow(UUID organisationId) {
        return jdbc.sql("SELECT * FROM organisation WHERE id = ?")
                .param(organisationId)
                .query()
                .singleRow();
    }
}
