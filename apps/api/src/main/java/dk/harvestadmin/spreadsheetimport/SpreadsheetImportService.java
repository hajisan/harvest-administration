package dk.harvestadmin.spreadsheetimport;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.IsoWeeks;
import dk.harvestadmin.crops.CropService;
import dk.harvestadmin.crops.ImportedCrop;
import dk.harvestadmin.customers.CustomerService;
import dk.harvestadmin.customers.ImportedCustomer;
import dk.harvestadmin.prices.CropPriceService;
import dk.harvestadmin.prices.ImportedPrice;
import dk.harvestadmin.weighing.CustomerTotal;
import dk.harvestadmin.weighing.SpreadsheetWeighing;
import dk.harvestadmin.weighing.SpreadsheetWeighingResult;
import dk.harvestadmin.weighing.WeighingService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;

/**
 * Imports the harvest record read from the farm's spreadsheet into the administrator's organisation
 * (US-IM-01): customers, categories, crops, default price periods and weighings (AC1).
 *
 * <p>Everything happens in one transaction, which is only committed when it is asked for and every
 * control figure matches (AC2) and no cell imported before has changed. Otherwise it is rolled back,
 * so a dry run shows exactly what a real run would do, and a failed run leaves nothing behind.
 * Existing customers, categories and crops are reused, and cells imported before are recognised, so
 * running it again creates no duplicates (AC5).
 */
@Service
class SpreadsheetImportService {

    private final CustomerService customers;
    private final CropService crops;
    private final CropPriceService prices;
    private final WeighingService weighings;

    SpreadsheetImportService(
            CustomerService customers, CropService crops, CropPriceService prices, WeighingService weighings) {
        this.customers = customers;
        this.crops = crops;
        this.prices = prices;
        this.weighings = weighings;
    }

    /**
     * Imports the record, and saves it only if {@code commit} is set and everything matches.
     *
     * @param customerNames the customers of the week sheets, in the settings file's order
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public ImportReport importRecord(
            AuthenticatedUser admin,
            HarvestRecord record,
            List<String> customerNames,
            ImportSettings.Expected expected,
            boolean commit) {
        List<String> counts = new ArrayList<>();
        counts.add("Week sheets read: " + record.weekSheets().size()
                + (record.ignoredSheets().isEmpty() ? "" : ", other sheets left out: " + record.ignoredSheets()));
        Map<String, UUID> customerIds = importCustomers(admin, customerNames, counts);
        Map<String, UUID> cropIds = importCrops(admin, record, counts);
        PricePeriods.Result periods = PricePeriods.derive(record.weekPrices());
        importPrices(admin, periods, cropIds, counts);
        List<String> changedCells = importWeighings(admin, record, customerIds, cropIds, counts);

        List<ImportReport.Check> checks = new ArrayList<>();
        List<String> notes = new ArrayList<>();
        checkReadCounts(record, expected, checks);
        checkTotals(admin, record, customerIds, expected, checks, notes);

        boolean matches = changedCells.isEmpty() && checks.stream().allMatch(ImportReport.Check::ok);
        boolean committed = commit && matches;
        if (!committed) {
            TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
        }
        return new ImportReport(
                !commit,
                committed,
                counts,
                checks,
                changedCells,
                periods.conflicts().stream().map(SpreadsheetImportService::describe).toList(),
                notes);
    }

    private Map<String, UUID> importCustomers(AuthenticatedUser admin, List<String> names, List<String> counts) {
        Map<String, UUID> ids = new LinkedHashMap<>();
        int created = 0;
        for (String name : names) {
            if (!ids.containsKey(name)) {
                ImportedCustomer customer = customers.findOrCreate(admin, name);
                ids.put(name, customer.id());
                created += customer.created() ? 1 : 0;
            }
        }
        counts.add("Customers: " + created + " created, " + (ids.size() - created) + " already there");
        return ids;
    }

    private Map<String, UUID> importCrops(AuthenticatedUser admin, HarvestRecord record, List<String> counts) {
        Map<String, UUID> ids = new HashMap<>();
        int created = 0;
        int categoriesCreated = 0;
        for (Map.Entry<String, String> crop : record.cropCategories().entrySet()) {
            CropName name = CropName.of(crop.getKey());
            ImportedCrop imported = crops.findOrCreate(admin, crop.getValue(), name.name(), name.variety());
            ids.put(crop.getKey(), imported.id());
            created += imported.created() ? 1 : 0;
            categoriesCreated += imported.categoryCreated() ? 1 : 0;
        }
        counts.add("Categories: " + record.categories().size() + " read, " + categoriesCreated + " created");
        counts.add("Crops: " + record.cropCategories().size() + " read, " + created + " created, "
                + (record.cropCategories().size() - created) + " already there");
        return ids;
    }

    private void importPrices(
            AuthenticatedUser admin, PricePeriods.Result periods, Map<String, UUID> cropIds, List<String> counts) {
        int crops = 0;
        int periodCount = 0;
        int kept = 0;
        for (Map.Entry<String, List<ImportedPrice>> crop : periods.byCrop().entrySet()) {
            if (prices.importHistory(admin, cropIds.get(crop.getKey()), crop.getValue())) {
                crops++;
                periodCount += crop.getValue().size();
            } else {
                kept++;
            }
        }
        counts.add("Default prices: " + periodCount + " periods for " + crops + " crops created, "
                + kept + " crops already had prices and were left as they were");
    }

    private List<String> importWeighings(
            AuthenticatedUser admin,
            HarvestRecord record,
            Map<String, UUID> customerIds,
            Map<String, UUID> cropIds,
            List<String> counts) {
        int created = 0;
        int alreadyImported = 0;
        List<String> changed = new ArrayList<>();
        for (RecordedWeighing cell : record.weighings()) {
            SpreadsheetWeighingResult result = weighings.importFromSpreadsheet(
                    admin,
                    new SpreadsheetWeighing(
                            cropIds.get(cell.crop()),
                            customerIds.get(cell.customer()),
                            cell.day(),
                            cell.grams(),
                            cell.pricePerKg()));
            switch (result.outcome()) {
                case CREATED -> created++;
                case ALREADY_IMPORTED -> alreadyImported++;
                case CHANGED_SINCE_IMPORT -> changed.add(cell.cell() + " (" + cell.crop() + ", " + cell.day() + "): "
                        + result.storedNetGrams() + " g at " + price(result.storedPricePerKg()) + " imported, now "
                        + cell.grams() + " g at " + price(cell.pricePerKg()));
                case DELETED_SINCE_IMPORT -> changed.add(cell.cell() + " (" + cell.crop() + ", " + cell.day() + "): "
                        + result.storedNetGrams() + " g at " + price(result.storedPricePerKg())
                        + " imported, deleted in the app since");
            }
        }
        counts.add("Weighings: " + record.weighings().size() + " read, " + created + " created, "
                + alreadyImported + " already imported");
        return changed;
    }

    /** Counts are compared with what was read from the sheet, not with what was created. */
    private static void checkReadCounts(
            HarvestRecord record, ImportSettings.Expected expected, List<ImportReport.Check> checks) {
        List<RecordedWeighing> withoutPrice = record.weighings().stream()
                .filter(weighing -> weighing.pricePerKg() == null)
                .toList();
        checks.add(check("Weighings read", record.weighings().size(), expected.weighings()));
        checks.add(check("Weighings without price read", withoutPrice.size(), expected.weighingsWithoutPrice()));
        checks.add(check(
                "Grams without price read",
                withoutPrice.stream().mapToLong(RecordedWeighing::grams).sum(),
                expected.gramsWithoutPrice()));
        checks.add(check("Crops read", record.cropCategories().size(), expected.crops()));
        checks.add(check("Categories read", record.categories().size(), expected.categories()));
    }

    /** The imported weighings in the database, per customer and in total, each rounded to øre (BR-06). */
    private void checkTotals(
            AuthenticatedUser admin,
            HarvestRecord record,
            Map<String, UUID> customerIds,
            ImportSettings.Expected expected,
            List<ImportReport.Check> checks,
            List<String> notes) {
        Map<UUID, CustomerTotal> totals = record.firstDay()
                .map(first -> weighings.spreadsheetTotals(admin, first, record.lastDay().orElseThrow()))
                .orElse(List.of())
                .stream()
                .collect(Collectors.toMap(CustomerTotal::customerId, total -> total));
        checks.add(check(
                "Imported weighings in the database",
                totals.values().stream().mapToInt(CustomerTotal::weighings).sum(),
                record.weighings().size()));
        long allGrams = 0;
        BigDecimal allAmount = BigDecimal.ZERO.setScale(2);
        for (Map.Entry<String, UUID> customer : customerIds.entrySet()) {
            CustomerTotal total = totals.get(customer.getValue());
            long grams = total == null ? 0 : total.netGrams();
            BigDecimal amount = total == null ? BigDecimal.ZERO.setScale(2) : total.amount();
            ImportSettings.ExpectedTotal expectedTotal = expected.customers().get(customer.getKey());
            addTotalChecks(customer.getKey(), grams, amount, expectedTotal, checks, notes);
            allGrams += grams;
            allAmount = allAmount.add(amount);
        }
        addTotalChecks("Total", allGrams, allAmount, expected.total(), checks, notes);
        record.firstDay().ifPresent(first -> notes.add(
                "Weeks with weighings: " + week(first) + " to " + week(record.lastDay().orElseThrow())));
    }

    private static void addTotalChecks(
            String what,
            long grams,
            BigDecimal amount,
            ImportSettings.ExpectedTotal expected,
            List<ImportReport.Check> checks,
            List<String> notes) {
        checks.add(check(what + ", grams", grams, expected.grams()));
        checks.add(new ImportReport.Check(
                what + ", kr. rounded per weighing",
                amount.toPlainString(),
                expected.krRoundedPerWeighing().setScale(2).toPlainString()));
        notes.add(what + ": " + amount.subtract(expected.krUnrounded()).toPlainString()
                + " kr. compared with the sheet's unrounded " + expected.krUnrounded().toPlainString());
    }

    private static ImportReport.Check check(String what, long actual, long expected) {
        return new ImportReport.Check(what, Long.toString(actual), Long.toString(expected));
    }

    private static String describe(PricePeriods.Conflict conflict) {
        String prices = conflict.priceByCustomer().entrySet().stream()
                .map(entry -> entry.getKey() + " " + price(entry.getValue()))
                .collect(Collectors.joining(", "));
        return conflict.crop() + ", " + week(conflict.monday()) + ": " + prices + " -> " + price(conflict.chosen());
    }

    private static String week(LocalDate day) {
        return IsoWeeks.yearOf(day) + "-W" + String.format("%02d", IsoWeeks.weekOf(day));
    }

    private static String price(BigDecimal pricePerKg) {
        return pricePerKg == null ? "no price" : pricePerKg.setScale(2).toPlainString() + " kr./kg";
    }
}
