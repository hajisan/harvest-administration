package dk.harvestadmin.spreadsheetimport;

import java.io.PrintStream;
import java.util.List;

/**
 * What an import run did or, in a dry run, would have done (US-IM-01). It is printed to the
 * operator's terminal only, never logged, because it names the farm's crops and customers.
 *
 * @param committed whether the changes were saved
 * @param counts what was read, created and reused, one line each
 * @param checks the comparisons with the control figures (AC2)
 * @param changedCells cells imported before whose weight or price has changed since
 * @param conflicts weeks where the customers had different prices, and the default price chosen
 * @param notes figures shown for information, e.g. the difference to the unrounded total
 */
record ImportReport(
        boolean dryRun,
        boolean committed,
        List<String> counts,
        List<Check> checks,
        List<String> changedCells,
        List<String> conflicts,
        List<String> notes) {

    /** One control figure: what the import reached and what was expected. */
    record Check(String what, String actual, String expected) {

        boolean ok() {
            return actual.equals(expected);
        }
    }

    /** Every figure matches and no imported cell has changed, so the import can be saved. */
    boolean succeeded() {
        return changedCells.isEmpty() && checks.stream().allMatch(Check::ok);
    }

    void print(PrintStream out) {
        out.println();
        out.println(dryRun ? "Dry run: nothing is saved." : "Import of the harvest record.");
        counts.forEach(line -> out.println("  " + line));
        if (!conflicts.isEmpty()) {
            out.println("Weeks where the customers had different prices (" + conflicts.size()
                    + "). The weighings keep their own price, the default price is the one chosen:");
            conflicts.forEach(line -> out.println("  " + line));
        }
        out.println("Control figures:");
        checks.forEach(check -> out.println("  [" + (check.ok() ? "OK " : "ERR") + "] " + check.what() + ": "
                + check.actual() + (check.ok() ? "" : " (expected " + check.expected() + ")")));
        notes.forEach(line -> out.println("  " + line));
        if (!changedCells.isEmpty()) {
            out.println("Cells imported before that have changed in the sheet (" + changedCells.size() + "):");
            changedCells.forEach(line -> out.println("  " + line));
        }
        if (committed) {
            out.println("Saved.");
        } else if (succeeded()) {
            out.println("Everything matches. Run again with --" + SpreadsheetImportRunner.COMMIT + " to save it.");
        } else {
            out.println("Nothing is saved, because the figures above do not match.");
        }
        out.println();
    }
}
