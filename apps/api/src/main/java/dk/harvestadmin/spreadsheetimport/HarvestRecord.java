package dk.harvestadmin.spreadsheetimport;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * What the import read from the week sheets of the farm's harvest record (US-IM-01).
 *
 * @param categories the category names in the order they first appear
 * @param cropCategories each crop name as written in the sheet, with the category it first appears
 *     under, in the order the crops first appear
 * @param weighings every day cell with a weight on a crop's row
 * @param weekPrices every price typed on a crop's row
 * @param weekSheets the sheets read as week sheets
 * @param ignoredSheets the sheets that are not week sheets, e.g. the year overview
 * @param warnings things the import leaves out, as the sheet's own totals do, with the cells
 * @param problems things that stop the import, with the cells
 */
record HarvestRecord(
        List<String> categories,
        Map<String, String> cropCategories,
        List<RecordedWeighing> weighings,
        List<WeekPrice> weekPrices,
        List<String> weekSheets,
        List<String> ignoredSheets,
        List<String> warnings,
        List<String> problems) {

    /** The first day with a weight, if any. */
    Optional<LocalDate> firstDay() {
        return weighings.stream().map(RecordedWeighing::day).min(Comparator.naturalOrder());
    }

    /** The last day with a weight, if any. */
    Optional<LocalDate> lastDay() {
        return weighings.stream().map(RecordedWeighing::day).max(Comparator.naturalOrder());
    }
}
