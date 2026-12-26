package dk.harvestadmin.statements;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-MO-01 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 *
 * <p>Weighings are inserted directly, because the scale only takes today and yesterday and the
 * statement is about any month. All names and figures are made up.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class MonthlyStatementIntegrationTests {

    private static final String STATEMENTS = "/api/v1/monthly-statements";

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private JdbcClient jdbc;

    private AppUser admin;
    private BrowserSession adminBrowser;
    private String kale;
    private String spinach;
    private String restaurantA;
    private String restaurantB;
    private String farmShop;

    @BeforeEach
    void logInWithTwoCropsTwoRestaurantsAndAFarmShop() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        String cabbages = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Cabbages\"}"));
        kale = idOf(adminBrowser.post("/api/v1/crops", "{\"name\":\"Kale\",\"categoryId\":\"" + cabbages + "\"}"));
        spinach = idOf(adminBrowser.post("/api/v1/crops", "{\"name\":\"Spinach\",\"categoryId\":\"" + cabbages + "\"}"));
        restaurantA = customer("Restaurant A", true);
        restaurantB = customer("Restaurant B", true);
        farmShop = customer("Farm Shop", false);
    }

    /** AC1: one line per crop and price with kg, price per kg and amount, and a total. */
    @Nested
    class LinesAndTotal {

        @Test
        void marchStatementForRestaurantBShowsOneLinePerCropAndPriceWithTotal() throws Exception {
            weighing(kale, restaurantB, "2030-03-04", 2_000, "40.00");
            weighing(kale, restaurantB, "2030-03-18", 1_500, "40.00");
            weighing(spinach, restaurantB, "2030-03-12", 800, "60.00");
            weighing(kale, restaurantA, "2030-03-12", 9_000, "40.00");

            JsonNode march = statement(restaurantB, "2030-03");

            assertThat(march.get("customerId").asString()).isEqualTo(restaurantB);
            assertThat(march.get("customerName").asString()).isEqualTo("Restaurant B");
            assertThat(march.get("month").asString()).isEqualTo("2030-03");
            assertThat(march.get("from").asString()).isEqualTo("2030-03-01");
            assertThat(march.get("to").asString()).isEqualTo("2030-03-31");
            assertThat(march.get("lines")).hasSize(2);
            JsonNode kaleLine = lineOf(march, kale, "40.00");
            assertThat(kaleLine.get("priceStatus").asString()).isEqualTo("PRICED");
            assertThat(kaleLine.get("netGrams").asLong()).isEqualTo(3_500);
            assertThat(kaleLine.get("weighings").asInt()).isEqualTo(2);
            assertThat(amount(kaleLine)).isEqualByComparingTo("140.00");
            assertThat(amount(lineOf(march, spinach, "60.00"))).isEqualByComparingTo("48.00");
            assertThat(march.get("total").get("netGrams").asLong()).isEqualTo(4_300);
            assertThat(amount(march.get("total"))).isEqualByComparingTo("188.00");
        }

        /** BR-07: each weighing counts in the month of its own date. */
        @Test
        void weighingCountsInTheMonthOfItsDate() throws Exception {
            weighing(kale, restaurantB, "2030-02-28", 1_000, "40.00");
            weighing(kale, restaurantB, "2030-03-01", 2_000, "40.00");
            weighing(kale, restaurantB, "2030-03-31", 4_000, "40.00");
            weighing(kale, restaurantB, "2030-04-01", 8_000, "40.00");

            assertThat(statement(restaurantB, "2030-03").get("total").get("netGrams").asLong())
                    .isEqualTo(6_000);
        }

        /** US-VE-02: a deleted weighing no longer counts. */
        @Test
        void deletedWeighingDoesNotCount() throws Exception {
            weighing(kale, restaurantB, "2030-03-04", 2_000, "40.00");
            String deleted = weighing(kale, restaurantB, "2030-03-05", 1_000, "40.00");
            assertThat(adminBrowser.delete("/api/v1/weighings/" + deleted).statusCode()).isEqualTo(204);

            JsonNode march = statement(restaurantB, "2030-03");

            assertThat(lineOf(march, kale, "40.00").get("weighings").asInt()).isEqualTo(1);
            assertThat(amount(march.get("total"))).isEqualByComparingTo("80.00");
        }

        @Test
        void monthWithoutWeighingsHasNoLines() throws Exception {
            JsonNode march = statement(restaurantB, "2030-03");

            assertThat(march.get("lines")).isEmpty();
            assertThat(amount(march.get("total"))).isEqualByComparingTo("0.00");
        }

        @Test
        void missingOrInvalidMonthIsRejected() throws Exception {
            assertThat(adminBrowser.get(STATEMENTS + "?customerId=" + restaurantB).statusCode()).isEqualTo(400);
            assertThat(adminBrowser.get(STATEMENTS + "?customerId=" + restaurantB + "&month=2030-13").statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser.get(STATEMENTS + "?month=2030-03").statusCode()).isEqualTo(400);
        }
    }

    /** AC2: a customer marked not invoiced has no statement, decided by its setting. */
    @Nested
    class NotInvoiced {

        @Test
        void customerNotInvoicedHasNoStatement() throws Exception {
            weighing(kale, farmShop, "2030-03-04", 2_000, "40.00");

            HttpResponse<String> response = adminBrowser.get(query(farmShop, "2030-03"));

            assertThat(response.statusCode()).isEqualTo(409);
            assertThat(json.readTree(response.body()).get("detail").asString())
                    .isEqualTo(MonthlyStatementService.NOT_INVOICED);
        }

        /** As in US-OV-01, an archived customer with weighings in the month still has its statement. */
        @Test
        void archivedCustomerWithWeighingsInTheMonthHasItsStatement() throws Exception {
            weighing(kale, restaurantB, "2030-03-04", 2_000, "40.00");
            assertThat(adminBrowser.post("/api/v1/customers/" + restaurantB + "/archive", "").statusCode())
                    .isEqualTo(200);

            assertThat(amount(statement(restaurantB, "2030-03").get("total"))).isEqualByComparingTo("80.00");
        }
    }

    /** AC3: a crop with two prices in the month is two lines. */
    @Nested
    class TwoPrices {

        @Test
        void cropWithTwoPricesInMonthIsTwoLines() throws Exception {
            weighing(kale, restaurantB, "2030-03-04", 1_000, "40.00");
            weighing(kale, restaurantB, "2030-03-11", 1_000, "40.00");
            weighing(kale, restaurantB, "2030-03-25", 1_000, "45.00");

            JsonNode march = statement(restaurantB, "2030-03");

            assertThat(march.get("lines")).hasSize(2);
            assertThat(lineOf(march, kale, "40.00").get("netGrams").asLong()).isEqualTo(2_000);
            assertThat(amount(lineOf(march, kale, "45.00"))).isEqualByComparingTo("45.00");
        }

        /** BR-04 and US-PR-03: the weighing's own price, also when it came from a customer price. */
        @Test
        void customerPriceOnTheWeighingIsItsOwnLine() throws Exception {
            weighing(kale, restaurantB, "2030-03-04", 1_000, "40.00");
            weighing(kale, restaurantB, "2030-03-05", 1_000, "36.00");

            JsonNode march = statement(restaurantB, "2030-03");

            assertThat(march.get("lines"))
                    .extracting(line -> new BigDecimal(line.get("pricePerKg").asString())
                            .setScale(2)
                            .toPlainString())
                    .containsExactly("36.00", "40.00");
        }
    }

    /** AC4 and BR-06: amounts rounded to øre per weighing, and the lines add up to the total. */
    @Nested
    class Rounding {

        @Test
        void amountsAreRoundedPerWeighingAndLinesAddUpToTotal() throws Exception {
            // 0.333 kg at 12.50 kr. is 4.1625 kr., rounded 4.16. Three of them are 12.48 kr., where
            // rounding the line (0.999 kg, 12.4875 kr.) would give 12.49.
            weighing(kale, restaurantB, "2030-03-02", 333, "12.50");
            weighing(kale, restaurantB, "2030-03-03", 333, "12.50");
            weighing(kale, restaurantB, "2030-03-04", 333, "12.50");
            // 0.555 kg at 10.01 kr. is 5.55555 kr., rounded 5.56 each: 11.12, not 11.11.
            weighing(spinach, restaurantB, "2030-03-02", 555, "10.01");
            weighing(spinach, restaurantB, "2030-03-03", 555, "10.01");
            // 5 g at 1.00 kr. is half an øre, which rounds up.
            weighing(spinach, restaurantB, "2030-03-04", 5, "1.00");

            JsonNode march = statement(restaurantB, "2030-03");

            assertThat(amount(lineOf(march, kale, "12.50"))).isEqualByComparingTo("12.48");
            assertThat(amount(lineOf(march, spinach, "10.01"))).isEqualByComparingTo("11.12");
            assertThat(amount(lineOf(march, spinach, "1.00"))).isEqualByComparingTo("0.01");
            BigDecimal sumOfLines = BigDecimal.ZERO;
            for (JsonNode line : march.get("lines")) {
                sumOfLines = sumOfLines.add(amount(line));
            }
            assertThat(amount(march.get("total"))).isEqualByComparingTo(sumOfLines).isEqualByComparingTo("23.61");
        }
    }

    /** AC5 and US-VE-03: weighings missing a price, and weighings marked free. */
    @Nested
    class MissingPriceAndFree {

        @Test
        void missingPriceWeighingsAreALineAndCounted() throws Exception {
            weighing(kale, restaurantB, "2030-03-05", 1_000, "40.00");
            insert(kale, restaurantB, "2030-03-06", 2_400, null, "MISSING");
            insert(kale, restaurantB, "2030-03-07", 1_100, null, "MISSING");

            JsonNode march = statement(restaurantB, "2030-03");

            JsonNode missing = lineOf(march, kale, "MISSING");
            assertThat(missing.has("pricePerKg")).isFalse();
            assertThat(missing.get("weighings").asInt()).isEqualTo(2);
            assertThat(missing.get("netGrams").asLong()).isEqualTo(3_500);
            assertThat(amount(missing)).isEqualByComparingTo("0.00");
            JsonNode total = march.get("total");
            assertThat(total.get("netGrams").asLong()).isEqualTo(4_500);
            assertThat(amount(total)).isEqualByComparingTo("40.00");
            assertThat(total.get("missingPriceWeighings").asInt()).isEqualTo(2);
            assertThat(total.get("missingPriceGrams").asLong()).isEqualTo(3_500);
        }

        @Test
        void freeWeighingsAreALineWithZeroKr() throws Exception {
            insert(spinach, restaurantB, "2030-03-06", 700, null, "FREE");

            JsonNode march = statement(restaurantB, "2030-03");

            JsonNode free = lineOf(march, spinach, "FREE");
            assertThat(free.get("netGrams").asLong()).isEqualTo(700);
            assertThat(amount(free)).isEqualByComparingTo("0.00");
            assertThat(march.get("total").get("missingPriceWeighings").asInt()).isZero();
        }

        @Test
        void markingFreeOnTheStatementMovesTheWeighingToTheFreeLine() throws Exception {
            String weighing = insert(kale, restaurantB, "2030-03-06", 700, null, "MISSING");

            assertThat(adminBrowser.put("/api/v1/weighings/" + weighing + "/free", "{\"free\":true}").statusCode())
                    .isEqualTo(200);

            JsonNode march = statement(restaurantB, "2030-03");
            assertThat(march.get("lines")).singleElement().satisfies(line -> assertThat(
                            line.get("priceStatus").asString())
                    .isEqualTo("FREE"));
            assertThat(march.get("total").get("missingPriceWeighings").asInt()).isZero();
        }
    }

    /** AC6: the farm's name and organic certification number are on the statement. */
    @Nested
    class Head {

        @Test
        void statementCarriesFarmNameAndOrganicCertNumber() throws Exception {
            assertThat(adminBrowser.put("/api/v1/organisation/organic-cert-number", "{\"organicCertNumber\":\"DK-ØKO-000\"}")
                            .statusCode())
                    .isEqualTo(200);

            JsonNode march = statement(restaurantB, "2030-03");

            assertThat(march.get("organisationName").asString()).isEqualTo("Test Farm");
            assertThat(march.get("organicCertNumber").asString()).isEqualTo("DK-ØKO-000");
        }

        @Test
        void organicCertNumberIsLeftOutUntilEntered() throws Exception {
            assertThat(statement(restaurantB, "2030-03").has("organicCertNumber")).isFalse();
        }
    }

    /** AC8 and US-AU-04: only the administrator, and only the own organisation. */
    @Nested
    class Access {

        @Test
        void kitchenIsRejected() throws Exception {
            assertThat(loggedIn(colleague(Role.KITCHEN)).get(query(restaurantB, "2030-03")).statusCode())
                    .isEqualTo(403);
        }

        @Test
        void gardenerWithoutAdminIsRejected() throws Exception {
            assertThat(loggedIn(colleague(Role.GARDENER)).get(query(restaurantB, "2030-03")).statusCode())
                    .isEqualTo(403);
        }

        @Test
        void gardenerWhoIsAlsoAdminIsAllowed() throws Exception {
            assertThat(loggedIn(colleague(Role.GARDENER, Role.ADMIN))
                            .get(query(restaurantB, "2030-03"))
                            .statusCode())
                    .isEqualTo(200);
        }

        @Test
        void notLoggedInIsUnauthorised() throws Exception {
            assertThat(new BrowserSession(port).get(query(restaurantB, "2030-03")).statusCode())
                    .isEqualTo(401);
        }

        @Test
        void customerInOtherOrganisationIsNotFound() throws Exception {
            weighing(kale, restaurantB, "2030-03-04", 2_000, "40.00");
            BrowserSession other = loggedIn(testUsers.create("Other Admin", Role.ADMIN));

            assertThat(other.get(query(restaurantB, "2030-03")).statusCode()).isEqualTo(404);
        }

        @Test
        void unknownCustomerIsNotFound() throws Exception {
            assertThat(adminBrowser.get(query(UUID.randomUUID().toString(), "2030-03")).statusCode())
                    .isEqualTo(404);
        }

        @Test
        void weighingsOfOtherOrganisationNeverCount() throws Exception {
            weighing(kale, restaurantB, "2030-03-04", 2_000, "40.00");
            AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN);
            BrowserSession other = loggedIn(otherAdmin);
            String otherCategory = idOf(other.post("/api/v1/categories", "{\"name\":\"Roots\"}"));
            String otherCrop =
                    idOf(other.post("/api/v1/crops", "{\"name\":\"Carrot\",\"categoryId\":\"" + otherCategory + "\"}"));
            // A weighing in the other organisation that names this organisation's customer must not leak in.
            insertIn(otherAdmin, otherCrop, restaurantB, "2030-03-05", 9_000, new BigDecimal("10.00"), "PRICED");

            JsonNode march = statement(restaurantB, "2030-03");

            assertThat(march.get("lines")).singleElement().satisfies(line -> assertThat(
                            line.get("cropId").asString())
                    .isEqualTo(kale));
            assertThat(march.get("total").get("netGrams").asLong()).isEqualTo(2_000);
        }
    }

    private static String query(String customerId, String month) {
        return STATEMENTS + "?customerId=" + customerId + "&month=" + month;
    }

    private JsonNode statement(String customerId, String month) throws Exception {
        HttpResponse<String> response = adminBrowser.get(query(customerId, month));
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    /** The line of the crop at the price, or with the status {@code MISSING} or {@code FREE}. */
    private static JsonNode lineOf(JsonNode statement, String cropId, String priceOrStatus) {
        List<String> seen = new ArrayList<>();
        for (JsonNode line : statement.get("lines")) {
            String key = line.has("pricePerKg")
                    ? new BigDecimal(line.get("pricePerKg").asString()).setScale(2).toPlainString()
                    : line.get("priceStatus").asString();
            seen.add(line.get("cropId").asString() + " " + key);
            if (line.get("cropId").asString().equals(cropId) && key.equals(priceOrStatus)) {
                return line;
            }
        }
        throw new AssertionError("No line for " + cropId + " " + priceOrStatus + " in " + seen);
    }

    private static BigDecimal amount(JsonNode node) {
        return new BigDecimal(node.get("amount").asString());
    }

    private String customer(String name, boolean invoiced) throws Exception {
        return idOf(adminBrowser.post(
                "/api/v1/customers", "{\"name\":\"" + name + "\",\"invoiced\":" + invoiced + "}"));
    }

    private String weighing(String cropId, String customerId, String day, int netGrams, String pricePerKg) {
        return insert(cropId, customerId, day, netGrams, new BigDecimal(pricePerKg), "PRICED");
    }

    private String insert(
            String cropId, String customerId, String day, int netGrams, BigDecimal pricePerKg, String status) {
        return insertIn(admin, cropId, customerId, day, netGrams, pricePerKg, status);
    }

    private String insertIn(
            AppUser user,
            String cropId,
            String customerId,
            String day,
            int netGrams,
            BigDecimal pricePerKg,
            String status) {
        return jdbc.sql("""
                        INSERT INTO weighing (organisation_id, crop_id, customer_id, weighed_on, container_count,
                            tare_grams_each, gross_grams, net_grams, price_per_kg, price_status, created_by,
                            created_at, source)
                        VALUES (:organisation, :crop, :customer, :day, 0, 0, :grams, :grams, :price, :status,
                            :user, now(), 'SCALE')
                        RETURNING id
                        """)
                .param("organisation", user.getOrganisationId())
                .param("crop", UUID.fromString(cropId))
                .param("customer", UUID.fromString(customerId))
                .param("day", LocalDate.parse(day))
                .param("grams", netGrams)
                .param("price", pricePerKg)
                .param("status", status)
                .param("user", user.getId())
                .query(UUID.class)
                .single()
                .toString();
    }

    private AppUser colleague(Role... roles) {
        return testUsers.createIn(admin.getOrganisationId(), "Test Colleague", roles);
    }

    private String idOf(HttpResponse<String> created) throws Exception {
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json.readTree(created.body()).get("id").asString();
    }

    private BrowserSession loggedIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }
}
