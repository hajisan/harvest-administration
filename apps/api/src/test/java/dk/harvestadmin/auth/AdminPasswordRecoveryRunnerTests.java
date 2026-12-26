package dk.harvestadmin.auth;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.auth.AdminPasswordRecovery.RecoveryRefusedException;
import dk.harvestadmin.auth.AdminPasswordRecovery.Result;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;

/** How the {@code --recover-admin} command reads its argument, reports and exits (#85). */
class AdminPasswordRecoveryRunnerTests {

    private static final UUID USER_ID = UUID.randomUUID();

    private final List<String> recoveredEmails = new ArrayList<>();
    private final ByteArrayOutputStream out = new ByteArrayOutputStream();
    private final ByteArrayOutputStream err = new ByteArrayOutputStream();

    @Test
    void withoutTheArgumentNothingHappens() {
        AdminPasswordRecoveryRunner runner = runnerReturning(new Result(USER_ID, "temporary-secret", false));

        runner.run(new DefaultApplicationArguments("--spring.profiles.active=default", "admin@example.com"));

        assertThat(recoveredEmails).isEmpty();
        assertThat(runner.getExitCode()).isZero();
        assertThat(out.toString(StandardCharsets.UTF_8)).isEmpty();
    }

    @Test
    void printsTheTemporaryPasswordAndExitsWithZero() {
        AdminPasswordRecoveryRunner runner = runnerReturning(new Result(USER_ID, "temporary-secret", false));

        runner.run(new DefaultApplicationArguments("--recover-admin=admin@example.com"));

        assertThat(recoveredEmails).containsExactly("admin@example.com");
        assertThat(runner.getExitCode()).isZero();
        assertThat(out.toString(StandardCharsets.UTF_8))
                .contains("Temporary password: temporary-secret")
                .contains("docker compose restart api")
                .doesNotContain("now an active administrator");
    }

    @Test
    void tellsTheOperatorWhenAdminAccessWasRestored() {
        AdminPasswordRecoveryRunner runner = runnerReturning(new Result(USER_ID, "temporary-secret", true));

        runner.run(new DefaultApplicationArguments("--recover-admin=admin@example.com"));

        assertThat(out.toString(StandardCharsets.UTF_8)).contains("now an active administrator");
    }

    @Test
    void exitsWithNonZeroAndNoPasswordWhenRecoveryIsRefused() {
        AdminPasswordRecoveryRunner runner = runnerRefusing("No user has the e-mail admin@example.com");

        runner.run(new DefaultApplicationArguments("--recover-admin=admin@example.com"));

        assertThat(runner.getExitCode()).isEqualTo(AdminPasswordRecoveryRunner.REFUSED);
        assertThat(err.toString(StandardCharsets.UTF_8)).contains("No user has the e-mail admin@example.com");
        assertThat(out.toString(StandardCharsets.UTF_8)).doesNotContain("Temporary password");
    }

    @Test
    void exitsWithUsageErrorWithoutAnEmailOrWithSeveral() {
        AdminPasswordRecoveryRunner withoutEmail = runnerReturning(new Result(USER_ID, "temporary-secret", false));
        AdminPasswordRecoveryRunner withSeveral = runnerReturning(new Result(USER_ID, "temporary-secret", false));

        withoutEmail.run(new DefaultApplicationArguments("--recover-admin"));
        withSeveral.run(new DefaultApplicationArguments("--recover-admin=a@example.com", "--recover-admin=b@example.com"));

        assertThat(withoutEmail.getExitCode()).isEqualTo(AdminPasswordRecoveryRunner.USAGE_ERROR);
        assertThat(withSeveral.getExitCode()).isEqualTo(AdminPasswordRecoveryRunner.USAGE_ERROR);
        assertThat(recoveredEmails).isEmpty();
    }

    @Test
    void isRequestedOnlyByTheCommandLineOption() {
        assertThat(AdminPasswordRecoveryRunner.isRequested("--recover-admin=admin@example.com")).isTrue();
        assertThat(AdminPasswordRecoveryRunner.isRequested()).isFalse();
        assertThat(AdminPasswordRecoveryRunner.isRequested("--server.port=8080")).isFalse();
    }

    private AdminPasswordRecoveryRunner runnerReturning(Result result) {
        return runnerWith(new AdminPasswordRecovery(null, null) {
            @Override
            public Result recover(String email) {
                recoveredEmails.add(email);
                return result;
            }
        });
    }

    private AdminPasswordRecoveryRunner runnerRefusing(String reason) {
        return runnerWith(new AdminPasswordRecovery(null, null) {
            @Override
            public Result recover(String email) {
                throw new RecoveryRefusedException(reason);
            }
        });
    }

    private AdminPasswordRecoveryRunner runnerWith(AdminPasswordRecovery recovery) {
        return new AdminPasswordRecoveryRunner(
                recovery,
                new PrintStream(out, true, StandardCharsets.UTF_8),
                new PrintStream(err, true, StandardCharsets.UTF_8));
    }
}
