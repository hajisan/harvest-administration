package dk.harvestadmin.auth;

import dk.harvestadmin.auth.AdminPasswordRecovery.RecoveryRefusedException;
import java.io.PrintStream;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.stereotype.Component;

/**
 * Runs {@link AdminPasswordRecovery} when the API is started with {@code --recover-admin=<e-mail>}
 * (#85). The operator runs it as a one-off command on the server, see {@code infra/README.md}.
 *
 * <p>The e-mail is only read from the command line, never from properties or the environment. A
 * {@code RECOVER_ADMIN} variable left in a {@code .env} file would otherwise reset the password
 * on every restart. With the option, the application starts without a web server and exits when
 * the recovery is done (see {@code ApiApplication}).
 *
 * <p>The temporary password is printed to the operator's terminal once and never logged.
 */
@Component
public class AdminPasswordRecoveryRunner implements ApplicationRunner, ExitCodeGenerator {

    /** The command-line option, e.g. {@code --recover-admin=admin@example.com}. */
    public static final String OPTION = "recover-admin";

    static final int REFUSED = 1;
    static final int USAGE_ERROR = 2;

    private static final Logger log = LoggerFactory.getLogger(AdminPasswordRecoveryRunner.class);

    private final AdminPasswordRecovery recovery;
    private final PrintStream out;
    private final PrintStream err;
    private int exitCode;

    @Autowired
    AdminPasswordRecoveryRunner(AdminPasswordRecovery recovery) {
        this(recovery, System.out, System.err);
    }

    /** With other streams than the terminal's, for tests. */
    AdminPasswordRecoveryRunner(AdminPasswordRecovery recovery, PrintStream out, PrintStream err) {
        this.recovery = recovery;
        this.out = out;
        this.err = err;
    }

    /** Whether the command line asks for a recovery. */
    public static boolean isRequested(String... args) {
        return new DefaultApplicationArguments(args).containsOption(OPTION);
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!args.containsOption(OPTION)) {
            return;
        }
        List<String> emails = args.getOptionValues(OPTION);
        if (emails.size() != 1 || emails.getFirst().isBlank()) {
            err.println("Usage: --" + OPTION + "=<e-mail of the administrator>");
            exitCode = USAGE_ERROR;
            return;
        }
        String email = emails.getFirst();
        try {
            report(email, recovery.recover(email));
        } catch (RecoveryRefusedException e) {
            err.println("Password not recovered: " + e.getMessage());
            exitCode = REFUSED;
        }
    }

    @Override
    public int getExitCode() {
        return exitCode;
    }

    private void report(String email, AdminPasswordRecovery.Result result) {
        log.info(
                "Administrator password recovered for user id {} (admin access restored: {})",
                result.userId(),
                result.adminAccessRestored());
        out.println();
        out.println("Recovered the password of " + email + ".");
        if (result.adminAccessRestored()) {
            out.println("The organisation had no active administrator, so this user is now an active administrator.");
        }
        out.println("Temporary password: " + result.temporaryPassword());
        out.println("The user must choose their own password at the next login.");
        out.println("Now restart the API to end every session: docker compose restart api");
        out.println();
    }
}
