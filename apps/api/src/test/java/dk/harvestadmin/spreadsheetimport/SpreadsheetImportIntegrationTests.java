package dk.harvestadmin.spreadsheetimport;

import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.RESTAURANT_A;
import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.RESTAURANT_B;
import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.WEEK_2_MONDAY;
import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.WEEK_3_MONDAY;
import static dk.harvestadmin.spreadsheetimport.FictionalHarvestRecord.YEAR;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.CommandLineAdmin;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.ObjectMapper;

/**
 * US-IM-01: the import command against the running application and a real PostgreSQL database,
 * with a fictional harvest record written for each test (AC6). Each test imports into its own
 * organisation, as the administrator the command names.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class SpreadsheetImportIntegrationTests {

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private CommandLineAdmin commandLineAdmin;

    @Autowired
    private SpreadsheetImportService importService;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private ObjectMapper json;

    @TempDir
    private Path folder;

    private AppUser admin;
    private Path settings;

    @BeforeEach
    void writeTheFictionalRecordAndCreateAnAdministrator() throws Exception {
        admin = testUsers.create("Import Admin", Role.ADMIN);
        settings = FictionalHarvestRecord.writeStandard(folder);
    }

    /** AC1. */
    @Test
    void importCreatesCropsCategoriesCustomersPricesAndWeighings() {
        Run run = importAs(admin, "--import-commit");

        assertThat(run.exitCode()).as(run.output()).isZero();
        assertThat(run.out()).contains("Saved.");
        assertThat(jdbc.sql("SELECT name, invoiced FROM customer WHERE organisation_id = ? ORDER BY name")
                        .param(organisation())
                        .query((rs, row) -> tuple(rs.getString(1), rs.getBoolean(2)))
                        .list())
                .containsExactly(tuple(RESTAURANT_A, true), tuple(RESTAURANT_B, true));
        assertThat(jdbc.sql("""
                        SELECT c.name, c.variety, k.name FROM crop c JOIN category k ON k.id = c.category_id
                        WHERE c.organisation_id = ? ORDER BY c.name""")
                        .param(organisation())
                        .query((rs, row) -> tuple(rs.getString(1), rs.getString(2), rs.getString(3)))
                        .list())
                .containsExactly(
                        tuple("Basil", null, "Herbs"), tuple("Kale", "Red Russian", "Leaves"), tuple("Spinach", null, "Leaves"));
        assertThat(prices()).containsExactly(
                tuple("Basil", WEEK_2_MONDAY, null, new BigDecimal("200.00")),
                tuple("Kale", WEEK_2_MONDAY, null, new BigDecimal("60.00")),
                tuple("Spinach", WEEK_2_MONDAY, WEEK_3_MONDAY.minusDays(1), new BigDecimal("100.00")),
                tuple("Spinach", WEEK_3_MONDAY, null, new BigDecimal("120.00")));
        assertThat(jdbc.sql("""
                        SELECT count(*) FROM weighing
                        WHERE organisation_id = ? AND source = 'SPREADSHEET' AND container_id IS NULL
                          AND gross_grams = net_grams AND created_by = ?""")
                        .params(organisation(), admin.getId())
                        .query(Integer.class)
                        .single())
                .isEqualTo(12);
        assertThat(run.out())
                .contains("Weighings: 12 read, 12 created, 0 already imported")
                .contains("Default prices: 4 periods for 3 crops created")
                .contains("Spinach, 2030-W03: Restaurant A 120.00 kr./kg, Restaurant B 110.00 kr./kg -> 120.00 kr./kg");
    }

    /** AC2, with each weighing rounded to øre before the amounts are added up (BR-06). */
    @Test
    void importTotalsMatchTheExpectedFigures() {
        Run run = importAs(admin, "--import-commit");

        assertThat(run.out())
                .doesNotContain("[ERR]")
                .contains("[OK ] Restaurant A, grams: 5250")
                .contains("[OK ] Restaurant A, kr. rounded per weighing: 464.00")
                .contains("[OK ] Restaurant B, grams: 3343")
                .contains("[OK ] Restaurant B, kr. rounded per weighing: 178.00")
                .contains("[OK ] Total, grams: 8593")
                .contains("[OK ] Total, kr. rounded per weighing: 642.00")
                .contains("Total: 0.01 kr. compared with the sheet's unrounded 641.99");
        assertThat(jdbc.sql("""
                        SELECT sum(round(net_grams * price_per_kg / 1000, 2)) FROM weighing
                        WHERE organisation_id = ? AND price_per_kg IS NOT NULL""")
                        .param(organisation())
                        .query(BigDecimal.class)
                        .single())
                .isEqualByComparingTo("642.00");
    }

    /** AC2. */
    @Test
    void importWithTotalsThatDoNotMatchIsRolledBack() throws Exception {
        FictionalHarvestRecord.writeSettings(folder, "harvest-record.xlsx", FictionalHarvestRecord.expectedJson(
                12, 5_250, "464.00", "464.00", 3_343, "177.99", "177.99", 8_593, "641.99", "641.99"));

        Run run = importAs(admin, "--import-commit");

        assertThat(run.exitCode()).isEqualTo(SpreadsheetImportRunner.FAILED);
        assertThat(run.out())
                .contains("[ERR] Restaurant B, kr. rounded per weighing: 178.00 (expected 177.99)")
                .contains("Nothing is saved");
        assertNothingImported();
    }

    /** AC3. */
    @Test
    void weighingWithoutPriceIsImportedAsMissingPrice() {
        importAs(admin, "--import-commit");

        assertThat(weighing(RESTAURANT_A, "Basil", WEEK_2_MONDAY.plusDays(4)))
                .containsEntry("net_grams", 300)
                .containsEntry("price_status", "MISSING")
                .containsEntry("price_per_kg", null);
    }

    /** AC3: 0 in the price column is a missing price, never 0 kr. */
    @Test
    void zeroPriceCountsAsMissingPrice() {
        importAs(admin, "--import-commit");

        assertThat(weighing(RESTAURANT_B, "Kale", WEEK_2_MONDAY.plusDays(3)))
                .containsEntry("net_grams", 1_500)
                .containsEntry("price_status", "MISSING")
                .containsEntry("price_per_kg", null);
    }

    /** AC4: week 3 of one customer has an inserted column, of the other an inserted row. */
    @Test
    void weekSheetsWithAnInsertedColumnOrRowAreImported() {
        importAs(admin, "--import-commit");

        assertThat(weighing(RESTAURANT_A, "Spinach", WEEK_3_MONDAY))
                .containsEntry("net_grams", 1_200)
                .containsEntry("price_per_kg", new BigDecimal("120.00"));
        assertThat(weighing(RESTAURANT_B, "Spinach", WEEK_3_MONDAY.plusDays(1)))
                .containsEntry("net_grams", 800)
                .containsEntry("price_per_kg", new BigDecimal("110.00"));
    }

    /** BR-04: a weighing keeps the price of its own row, also where the default price is another. */
    @Test
    void weighingsKeepThePriceFromTheirOwnRow() {
        importAs(admin, "--import-commit");

        assertThat(weighing(RESTAURANT_B, "Basil", WEEK_3_MONDAY)).containsEntry("price_per_kg", new BigDecimal("1.00"));
    }

    @Nested
    class RunningItAgain {

        /** AC5. */
        @Test
        void importRunTwiceCreatesNoDuplicates() {
            importAs(admin, "--import-commit");
            Map<String, Integer> before = rowCounts();

            Run second = importAs(admin, "--import-commit");

            assertThat(second.exitCode()).as(second.output()).isZero();
            assertThat(second.out())
                    .contains("Customers: 0 created, 2 already there")
                    .contains("Categories: 2 read, 0 created")
                    .contains("Crops: 3 read, 0 created, 3 already there")
                    .contains("Default prices: 0 periods for 0 crops created, 3 crops already had prices")
                    .contains("Weighings: 12 read, 0 created, 12 already imported")
                    .doesNotContain("[ERR]");
            assertThat(rowCounts()).isEqualTo(before);
        }

        /** AC5: letter case does not matter, and the farm's own values are kept. */
        @Test
        void existingCropsCategoriesAndCustomersAreReused() {
            UUID leaves = insert("INSERT INTO category (organisation_id, name) VALUES (?, 'leaves') RETURNING id");
            UUID spinach = jdbc.sql("INSERT INTO crop (organisation_id, category_id, name) VALUES (?, ?, 'spinach') RETURNING id")
                    .params(organisation(), leaves)
                    .query(UUID.class)
                    .single();
            UUID restaurantA = insert(
                    "INSERT INTO customer (organisation_id, name, invoiced, tag_colour) VALUES (?, 'restaurant a', false, 'BLAABAER') RETURNING id");

            Run run = importAs(admin, "--import-commit");

            assertThat(run.exitCode()).as(run.output()).isZero();
            assertThat(count("category")).isEqualTo(2);
            assertThat(count("crop")).isEqualTo(3);
            assertThat(count("customer")).isEqualTo(2);
            assertThat(weighing(restaurantA, spinach, WEEK_2_MONDAY)).containsEntry("net_grams", 1_000);
            assertThat(jdbc.sql("SELECT invoiced FROM customer WHERE id = ?").param(restaurantA).query(Boolean.class).single())
                    .isFalse();
        }

        /** AC5: prices the farm has set in the app are never overwritten. */
        @Test
        void cropsThatAlreadyHavePricesKeepThem() {
            importAs(admin, "--import-commit");
            jdbc.sql("""
                    DELETE FROM crop_price WHERE crop_id IN (
                      SELECT id FROM crop WHERE organisation_id = ? AND name IN ('Basil', 'Kale'))""")
                    .param(organisation())
                    .update();
            jdbc.sql("UPDATE crop_price SET price_per_kg = 99 WHERE organisation_id = ?").param(organisation()).update();

            Run run = importAs(admin, "--import-commit");

            assertThat(run.out()).contains("Default prices: 2 periods for 2 crops created, 1 crops already had prices");
            assertThat(prices()).extracting(price -> price.toList().get(0) + " " + price.toList().get(3))
                    .containsExactly("Basil 200.00", "Kale 60.00", "Spinach 99.00", "Spinach 99.00");
        }

        /** A cell imported before whose weight has changed in the sheet stops the run. */
        @Test
        void changedCellOnRerunIsRejected() throws Exception {
            importAs(admin, "--import-commit");
            TestWorkbook changed = FictionalHarvestRecord.standardWorkbook();
            changed.sheet("Uge 2 " + FictionalHarvestRecord.NORTH).value(4, 1, 1_100);
            changed.write(folder.resolve("harvest-record.xlsx"));
            Map<String, Integer> before = rowCounts();

            Run run = importAs(admin, "--import-commit");

            assertThat(run.exitCode()).isEqualTo(SpreadsheetImportRunner.FAILED);
            assertThat(run.out())
                    .contains("Cells imported before that have changed in the sheet (1):")
                    .contains("Uge 2 Nord!B4 (Spinach, 2030-01-07): 1000 g at 100.00 kr./kg imported, now 1100 g at 100.00 kr./kg")
                    .contains("Nothing is saved");
            assertThat(weighing(RESTAURANT_A, "Spinach", WEEK_2_MONDAY)).containsEntry("net_grams", 1_000);
            assertThat(rowCounts()).isEqualTo(before);
        }

        /**
         * A cell whose weighing has been deleted in the app since (US-VE-02) stops the run as a changed
         * cell, and the control figures no longer count it. How a rerun should treat cells the farm has
         * corrected on purpose is not decided, so nothing is overwritten.
         */
        @Test
        void deletedCellOnRerunIsRejected() {
            importAs(admin, "--import-commit");
            jdbc.sql("""
                    UPDATE weighing SET deleted_at = now(), deleted_by = ?
                    WHERE organisation_id = ? AND customer_id = ? AND crop_id = ? AND weighed_on = ?""")
                    .params(admin.getId(), organisation(), customerId(RESTAURANT_A), cropId("Spinach"), WEEK_2_MONDAY)
                    .update();
            Map<String, Integer> before = rowCounts();

            Run run = importAs(admin, "--import-commit");

            assertThat(run.exitCode()).isEqualTo(SpreadsheetImportRunner.FAILED);
            assertThat(run.out())
                    .contains("Cells imported before that have changed in the sheet (1):")
                    .contains("Uge 2 Nord!B4 (Spinach, 2030-01-07): 1000 g at 100.00 kr./kg imported, deleted in the"
                            + " app since")
                    .contains("Nothing is saved");
            assertThat(rowCounts()).isEqualTo(before);
        }

        /** A changed price stops the run too. */
        @Test
        void changedPriceOnRerunIsRejected() throws Exception {
            importAs(admin, "--import-commit");
            TestWorkbook changed = FictionalHarvestRecord.standardWorkbook();
            changed.sheet("Uge 2 " + FictionalHarvestRecord.NORTH).value(4, 8, 105);
            changed.write(folder.resolve("harvest-record.xlsx"));

            Run run = importAs(admin, "--import-commit");

            assertThat(run.exitCode()).isEqualTo(SpreadsheetImportRunner.FAILED);
            assertThat(run.out()).contains("Uge 2 Nord!B4", "Uge 2 Nord!D4", "now 1000 g at 105.00 kr./kg");
        }
    }

    @Test
    void dryRunSavesNothing() {
        Run run = importAs(admin);

        assertThat(run.exitCode()).as(run.output()).isZero();
        assertThat(run.out())
                .contains("Dry run: nothing is saved.")
                .contains("Weighings: 12 read, 12 created")
                .contains("[OK ] Total, kr. rounded per weighing: 642.00")
                .contains("Everything matches. Run again with --import-commit to save it.");
        assertNothingImported();
    }

    @Test
    void problemsInTheSheetStopTheImport() throws Exception {
        TestWorkbook withText = FictionalHarvestRecord.standardWorkbook();
        withText.sheet("Uge 2 " + FictionalHarvestRecord.SOUTH).value(4, 3, "a lot");
        withText.write(folder.resolve("harvest-record.xlsx"));

        Run run = importAs(admin, "--import-commit");

        assertThat(run.exitCode()).isEqualTo(SpreadsheetImportRunner.FAILED);
        assertThat(run.err()).contains("Correct these cells", "Uge 2 Syd!D4: \"a lot\" is not a number");
        assertNothingImported();
    }

    @Test
    void missingOptionsAreAUsageError() {
        Run run = run("--import-spreadsheet=" + settings, "--import-as=" + admin.getEmail());

        assertThat(run.exitCode()).isEqualTo(SpreadsheetImportRunner.USAGE_ERROR);
        assertThat(run.err()).contains("Usage: --import-spreadsheet=<settings file>");
    }

    @Test
    void aSettingsFileWithoutControlFiguresIsRefused() throws Exception {
        java.nio.file.Files.writeString(settings, """
                { "file": "harvest-record.xlsx", "customerSheets": { "Nord": "Restaurant A" } }""");

        Run run = importAs(admin, "--import-commit");

        assertThat(run.exitCode()).isEqualTo(SpreadsheetImportRunner.FAILED);
        assertThat(run.err()).contains("Nothing imported: \"expected\" is missing or not an object");
    }

    /** The command acts as an active administrator with their own password, and no one else (US-AU-04). */
    @Nested
    class WhoCanImport {

        @Test
        void importAsUserWithoutAdminRoleIsRefused() {
            AppUser gardener = testUsers.createIn(organisation(), "Gardener", Role.GARDENER, Role.KITCHEN);

            Run run = importAs(gardener, "--import-commit");

            assertThat(run.exitCode()).isEqualTo(SpreadsheetImportRunner.FAILED);
            assertThat(run.err()).contains("Nothing imported: " + gardener.getEmail() + " is not an administrator");
            assertNothingImported();
        }

        @Test
        void importAsUnknownEmailIsRefused() {
            Run run = run(options("nobody-import@example.com", "--import-commit"));

            assertThat(run.exitCode()).isEqualTo(SpreadsheetImportRunner.FAILED);
            assertThat(run.err()).contains("No user has the e-mail nobody-import@example.com");
        }

        @Test
        void importAsDeactivatedAdminIsRefused() {
            testUsers.deactivate(admin);

            Run run = importAs(admin, "--import-commit");

            assertThat(run.err()).contains(admin.getEmail() + " is deactivated");
            assertNothingImported();
        }

        @Test
        void importAsAdminWithTemporaryPasswordIsRefused() {
            testUsers.requirePasswordChange(admin);

            Run run = importAs(admin, "--import-commit");

            assertThat(run.err()).contains(admin.getEmail() + " has a temporary password");
            assertNothingImported();
        }
    }

    /** Organisation scope (ADR-0005, US-AU-04). */
    @Nested
    class OtherOrganisations {

        @Test
        void cropsOfAnotherOrganisationAreNotReused() {
            AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN);
            UUID otherLeaves = jdbc.sql("INSERT INTO category (organisation_id, name) VALUES (?, 'Leaves') RETURNING id")
                    .param(otherAdmin.getOrganisationId())
                    .query(UUID.class)
                    .single();
            UUID otherSpinach = jdbc.sql(
                            "INSERT INTO crop (organisation_id, category_id, name) VALUES (?, ?, 'Spinach') RETURNING id")
                    .params(otherAdmin.getOrganisationId(), otherLeaves)
                    .query(UUID.class)
                    .single();

            Run run = importAs(admin, "--import-commit");

            assertThat(run.out()).contains("Crops: 3 read, 3 created, 0 already there");
            assertThat(jdbc.sql("SELECT count(*) FROM weighing WHERE crop_id = ?").param(otherSpinach).query(Integer.class).single())
                    .isZero();
            assertThat(jdbc.sql("SELECT count(*) FROM crop_price WHERE crop_id = ?").param(otherSpinach).query(Integer.class).single())
                    .isZero();
        }

        @Test
        void weighingsOfAnotherOrganisationDoNotCountInTotals() throws Exception {
            AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN);
            assertThat(importAs(otherAdmin, "--import-commit").exitCode()).isZero();

            Run run = importAs(admin, "--import-commit");

            assertThat(run.exitCode()).as(run.output()).isZero();
            assertThat(run.out())
                    .contains("Customers: 2 created")
                    .contains("Weighings: 12 read, 12 created, 0 already imported")
                    .contains("[OK ] Imported weighings in the database: 12")
                    .contains("[OK ] Total, grams: 8593");
        }
    }

    /** The rule that a weighing is dated today or yesterday still holds in the API. */
    @Test
    void theApiStillOnlyAcceptsWeighingsFromTodayOrYesterday() throws Exception {
        importAs(admin, "--import-commit");
        AppUser gardener = testUsers.createIn(organisation(), "Gardener", Role.GARDENER);
        BrowserSession browser = new BrowserSession(port);
        browser.login(gardener.getEmail(), TestUsers.PASSWORD);
        UUID spinach = cropId("Spinach");
        UUID restaurantA = customerId(RESTAURANT_A);

        HttpResponse<String> response = browser.post("/api/v1/weighings", """
                {"idempotencyKey":"%s","cropId":"%s","customerId":"%s","grossGrams":1000,"weighedOn":"%s"}"""
                .formatted(UUID.randomUUID(), spinach, restaurantA, WEEK_2_MONDAY));

        assertThat(response.statusCode()).isEqualTo(400);
        assertThat(json.readTree(response.body()).get("detail").asString()).isEqualTo("A weighing is dated today or yesterday");
        assertThat(browser.post("/api/v1/weighings", """
                {"idempotencyKey":"%s","cropId":"%s","customerId":"%s","grossGrams":1000}"""
                        .formatted(UUID.randomUUID(), spinach, restaurantA)).statusCode())
                .isEqualTo(201);
    }

    /** Started with the options on the command line, as the operator does. */
    @Test
    void theRunnerReadsItsOptionsFromTheCommandLine() {
        Run run = run(options(admin.getEmail()));

        assertThat(run.exitCode()).as(run.output()).isZero();
        assertThat(run.out()).contains("Dry run");
    }

    private record Run(int exitCode, String out, String err) {

        String output() {
            return out + err;
        }
    }

    private Run importAs(AppUser user, String... extra) {
        return run(options(user.getEmail(), extra));
    }

    private String[] options(String email, String... extra) {
        List<String> args = new ArrayList<>(List.of(
                "--import-spreadsheet=" + settings, "--import-as=" + email, "--import-year=" + YEAR));
        args.addAll(List.of(extra));
        return args.toArray(String[]::new);
    }

    private Run run(String... args) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ByteArrayOutputStream err = new ByteArrayOutputStream();
        SpreadsheetImportRunner runner = new SpreadsheetImportRunner(
                commandLineAdmin,
                importService,
                new PrintStream(out, true, StandardCharsets.UTF_8),
                new PrintStream(err, true, StandardCharsets.UTF_8));
        runner.run(new DefaultApplicationArguments(args));
        return new Run(runner.getExitCode(), out.toString(StandardCharsets.UTF_8), err.toString(StandardCharsets.UTF_8));
    }

    private UUID organisation() {
        return admin.getOrganisationId();
    }

    private UUID insert(String sql) {
        return jdbc.sql(sql).param(organisation()).query(UUID.class).single();
    }

    private int count(String table) {
        return jdbc.sql("SELECT count(*) FROM " + table + " WHERE organisation_id = ?")
                .param(organisation())
                .query(Integer.class)
                .single();
    }

    private Map<String, Integer> rowCounts() {
        return Map.of(
                "category", count("category"),
                "crop", count("crop"),
                "customer", count("customer"),
                "crop_price", count("crop_price"),
                "weighing", count("weighing"));
    }

    private void assertNothingImported() {
        assertThat(rowCounts()).containsOnly(
                Map.entry("category", 0),
                Map.entry("crop", 0),
                Map.entry("customer", 0),
                Map.entry("crop_price", 0),
                Map.entry("weighing", 0));
    }

    private List<org.assertj.core.groups.Tuple> prices() {
        return jdbc.sql("""
                        SELECT c.name, p.valid_from, p.valid_to, p.price_per_kg FROM crop_price p
                        JOIN crop c ON c.id = p.crop_id
                        WHERE p.organisation_id = ? ORDER BY c.name, p.valid_from""")
                .param(organisation())
                .query((rs, row) -> tuple(
                        rs.getString(1),
                        rs.getObject(2, LocalDate.class),
                        rs.getObject(3, LocalDate.class),
                        rs.getBigDecimal(4)))
                .list();
    }

    private UUID cropId(String name) {
        return jdbc.sql("SELECT id FROM crop WHERE organisation_id = ? AND name = ?")
                .params(organisation(), name)
                .query(UUID.class)
                .single();
    }

    private UUID customerId(String name) {
        return jdbc.sql("SELECT id FROM customer WHERE organisation_id = ? AND name = ?")
                .params(organisation(), name)
                .query(UUID.class)
                .single();
    }

    private Map<String, Object> weighing(String customer, String crop, LocalDate day) {
        return weighing(customerId(customer), cropId(crop), day);
    }

    private Map<String, Object> weighing(UUID customer, UUID crop, LocalDate day) {
        return jdbc.sql("""
                        SELECT net_grams, price_per_kg, price_status, source FROM weighing
                        WHERE organisation_id = ? AND customer_id = ? AND crop_id = ? AND weighed_on = ?""")
                .params(organisation(), customer, crop, day)
                .query()
                .singleRow();
    }
}
