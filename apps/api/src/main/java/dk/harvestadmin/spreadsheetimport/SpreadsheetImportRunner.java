package dk.harvestadmin.spreadsheetimport;

import dk.harvestadmin.auth.CommandLineAdmin;
import dk.harvestadmin.auth.CommandLineAdmin.AdminRefusedException;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.NotFoundException;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Path;
import java.util.List;
import org.dhatim.fastexcel.reader.ExcelReaderException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.stereotype.Component;

/**
 * Imports the farm's spreadsheet when the API is started with {@code --import-spreadsheet} (US-IM-01).
 * The operator runs it as a one-off command on the server, see {@code infra/README.md}:
 *
 * <pre>
 * --import-spreadsheet=&lt;settings file&gt; --import-as=&lt;administrator's e-mail&gt; --import-year=&lt;year&gt;
 * [--import-commit]
 * </pre>
 *
 * <p>Without {@code --import-commit} it is a dry run: everything is imported and checked in a
 * transaction that is rolled back, and the report shows what would happen. With it, the import is
 * saved only if every control figure matches. The options are only read from the command line, so a
 * variable left in an environment file cannot start an import, and the application exits when the
 * import is done (see {@code ApiApplication}).
 */
@Component
public class SpreadsheetImportRunner implements ApplicationRunner, ExitCodeGenerator {

    /** The command-line option with the settings file, e.g. {@code --import-spreadsheet=/import/import.json}. */
    public static final String OPTION = "import-spreadsheet";

    static final String AS = "import-as";
    static final String YEAR = "import-year";
    static final String COMMIT = "import-commit";

    static final int FAILED = 1;
    static final int USAGE_ERROR = 2;

    private final CommandLineAdmin commandLineAdmin;
    private final SpreadsheetImportService importService;
    private final PrintStream out;
    private final PrintStream err;
    private int exitCode;

    @Autowired
    SpreadsheetImportRunner(CommandLineAdmin commandLineAdmin, SpreadsheetImportService importService) {
        this(commandLineAdmin, importService, System.out, System.err);
    }

    /** With other streams than the terminal's, for tests. */
    SpreadsheetImportRunner(
            CommandLineAdmin commandLineAdmin,
            SpreadsheetImportService importService,
            PrintStream out,
            PrintStream err) {
        this.commandLineAdmin = commandLineAdmin;
        this.importService = importService;
        this.out = out;
        this.err = err;
    }

    /** Whether the command line asks for an import. */
    public static boolean isRequested(String... args) {
        return new DefaultApplicationArguments(args).containsOption(OPTION);
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!args.containsOption(OPTION)) {
            return;
        }
        String settingsFile = single(args, OPTION);
        String email = single(args, AS);
        Integer year = year(single(args, YEAR));
        if (settingsFile == null || email == null || year == null) {
            err.println("Usage: --" + OPTION + "=<settings file> --" + AS + "=<administrator's e-mail> --" + YEAR
                    + "=<year of week sheets without one> [--" + COMMIT + "]");
            exitCode = USAGE_ERROR;
            return;
        }
        exitCode = importFrom(Path.of(settingsFile), email, year, args.containsOption(COMMIT));
    }

    @Override
    public int getExitCode() {
        return exitCode;
    }

    private int importFrom(Path settingsFile, String email, int year, boolean commit) {
        try {
            ImportSettings settings = ImportSettings.read(settingsFile);
            List<WorkbookSheet> sheets = WorkbookReader.read(settings.workbook());
            HarvestRecord record = HarvestRecordParser.parse(sheets, settings.customerSheets(), year);
            print("Left out, as in the sheet's own totals", record.warnings(), out);
            if (!record.problems().isEmpty()) {
                print("Nothing imported. Correct these cells in the sheet first", record.problems(), err);
                return FAILED;
            }
            List<String> customerNames = List.copyOf(settings.customerSheets().values());
            ImportReport report = commandLineAdmin.runAs(email, admin ->
                    importService.importRecord(admin, record, customerNames, settings.expected(), commit));
            report.print(out);
            return report.succeeded() ? 0 : FAILED;
        } catch (IOException | ExcelReaderException e) {
            err.println("Nothing imported: the file could not be read: " + e.getMessage());
        } catch (AdminRefusedException
                | ImportSettings.InvalidSettingsException
                | InvalidValueException
                | NotFoundException
                | ConflictException e) {
            err.println("Nothing imported: " + e.getMessage());
        }
        return FAILED;
    }

    private static void print(String heading, List<String> lines, PrintStream stream) {
        if (!lines.isEmpty()) {
            stream.println(heading + " (" + lines.size() + "):");
            lines.forEach(line -> stream.println("  " + line));
        }
    }

    /** The option's one value, or {@code null} if it is missing, empty or given more than once. */
    private static String single(ApplicationArguments args, String option) {
        List<String> values = args.getOptionValues(option);
        if (values == null || values.size() != 1 || values.getFirst().isBlank()) {
            return null;
        }
        return values.getFirst().strip();
    }

    private static Integer year(String text) {
        try {
            return text == null ? null : Integer.valueOf(text);
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
