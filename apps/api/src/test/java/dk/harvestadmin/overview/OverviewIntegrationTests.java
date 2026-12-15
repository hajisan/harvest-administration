package dk.harvestadmin.overview;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.time.LocalDate;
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
 * US-OV-01 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 *
 * <p>Weighings are inserted directly, because the scale only takes today and yesterday and the
 * overview is about any period. All names and figures are made up.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class OverviewIntegrationTests {

    private static final String TOTALS = "/api/v1/overview/totals";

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
    private String restaurantA;
    private String restaurantB;
    private String farmShop;

    @BeforeEach
    void logInWithKaleTwoRestaurantsAndAFarmShop() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        String cabbages = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Cabbages\"}"));
        kale = idOf(adminBrowser.post("/api/v1/crops", "{\"name\":\"Kale\",\"categoryId\":\"" + cabbages + "\"}"));
        restaurantA = customer("Restaurant A", true);
        restaurantB = customer("Restaurant B", true);
        farmShop = customer("Farm Shop", false);
    }

    /** AC1: kg and kr. per customer and in total for a month. */
    @Nested
    class PerCustomerAndInTotal {

        @Test
        void totalsForMarchArePerCustomerAndInTotal() throws Exception {
            weighing(restaurantA, "2030-03-04", 2_000, "40.00");
            weighing(restaurantA, "2030-03-28", 1_500, "40.00");
            weighing(restaurantB, "2030-03-12", 1_000, "38.50");
            weighing(restaurantB, "2030-04-01", 9_000, "38.50");

            JsonNode march = totals("2030-03-01", "2030-03-31");

            assertThat(march.get("from").asString()).isEqualTo("2030-03-01");
            assertThat(march.get("to").asString()).isEqualTo("2030-03-31");
            JsonNode a = lineOf(march, restaurantA);
            assertThat(a.get("name").asString()).isEqualTo("Restaurant A");
            assertThat(a.get("totals").get("netGrams").asLong()).isEqualTo(3_500);
            assertThat(amount(a.get("totals"))).isEqualByComparingTo("140.00");
            assertThat(a.get("totals").get("weighings").asInt()).isEqualTo(2);
            JsonNode b = lineOf(march, restaurantB);
            assertThat(b.get("totals").get("netGrams").asLong()).isEqualTo(1_000);
            assertThat(amount(b.get("totals"))).isEqualByComparingTo("38.50");
            assertThat(march.get("total").get("netGrams").asLong()).isEqualTo(4_500);
            assertThat(amount(march.get("total"))).isEqualByComparingTo("178.50");
        }

        @Test
        void customerWithoutWeighingsInThePeriodIsListedWithZero() throws Exception {
            JsonNode empty = totals("2030-03-01", "2030-03-31");

            assertThat(empty.get("customers")).hasSize(3);
            assertThat(lineOf(empty, restaurantA).get("totals").get("netGrams").asLong()).isZero();
            assertThat(amount(empty.get("total"))).isEqualByComparingTo("0.00");
        }

        /** BR-06: each weighing is rounded to øre before the amounts are added up. */
        @Test
        void amountIsSumOfWeighingsRoundedEach() throws Exception {
            // 0.555 kg at 10.01 kr. is 5.55555 kr., rounded 5.56. Three of them are 16.68 kr., where
            // rounding the sum (16.66665) would give 16.67.
            weighing(restaurantA, "2030-03-02", 555, "10.01");
            weighing(restaurantA, "2030-03-03", 555, "10.01");
            weighing(restaurantA, "2030-03-04", 555, "10.01");
            // 5 g at 1.00 kr. is half an øre, which rounds up.
            weighing(restaurantB, "2030-03-02", 5, "1.00");

            JsonNode march = totals("2030-03-01", "2030-03-31");

            assertThat(amount(lineOf(march, restaurantA).get("totals"))).isEqualByComparingTo("16.68");
            assertThat(amount(lineOf(march, restaurantB).get("totals"))).isEqualByComparingTo("0.01");
            assertThat(amount(march.get("total"))).isEqualByComparingTo("16.69");
        }
    }

    /** AC2 and BR-07: each weighing counts in the month of its date. */
    @Nested
    class MonthOfTheWeighing {

        @Test
        void weekAcrossMonthEndIsSplitByWeighingDate() throws Exception {
            // Week 9 of 2030 runs from Monday 25 February to Sunday 3 March.
            weighing(restaurantA, "2030-02-28", 1_000, "40.00");
            weighing(restaurantA, "2030-03-01", 2_000, "40.00");
            weighing(restaurantA, "2030-03-03", 4_000, "40.00");

            JsonNode february = totals("2030-02-01", "2030-02-28");
            JsonNode march = totals("2030-03-01", "2030-03-31");
            JsonNode week9 = totals("2030-02-25", "2030-03-03");

            assertThat(lineOf(february, restaurantA).get("totals").get("netGrams").asLong()).isEqualTo(1_000);
            assertThat(lineOf(march, restaurantA).get("totals").get("netGrams").asLong()).isEqualTo(6_000);
            assertThat(lineOf(week9, restaurantA).get("totals").get("netGrams").asLong()).isEqualTo(7_000);
        }
    }

    /** AC3: any start and end date, both included. */
    @Nested
    class ChosenPeriod {

        @Test
        void chosenPeriodIncludesExactlyItsFirstAndLastDay() throws Exception {
            weighing(restaurantA, "2030-05-09", 100, "10.00");
            weighing(restaurantA, "2030-05-10", 200, "10.00");
            weighing(restaurantA, "2030-05-20", 400, "10.00");
            weighing(restaurantA, "2030-05-21", 800, "10.00");

            JsonNode period = totals("2030-05-10", "2030-05-20");

            assertThat(period.get("total").get("netGrams").asLong()).isEqualTo(600);
            assertThat(period.get("total").get("weighings").asInt()).isEqualTo(2);
        }

        @Test
        void oneDayPeriodIsAllowed() throws Exception {
            weighing(restaurantA, "2030-05-10", 200, "10.00");

            assertThat(totals("2030-05-10", "2030-05-10").get("total").get("netGrams").asLong())
                    .isEqualTo(200);
        }

        @Test
        void startAfterEndIsRejected() throws Exception {
            HttpResponse<String> response = adminBrowser.get(TOTALS + "?from=2030-05-21&to=2030-05-20");

            assertThat(response.statusCode()).isEqualTo(400);
            assertThat(json.readTree(response.body()).get("detail").asString())
                    .isEqualTo(OverviewService.START_AFTER_END);
        }

        @Test
        void missingOrInvalidDayIsRejected() throws Exception {
            assertThat(adminBrowser.get(TOTALS + "?from=2030-05-21").statusCode()).isEqualTo(400);
            assertThat(adminBrowser.get(TOTALS + "?from=21-05-2030&to=2030-05-22").statusCode())
                    .isEqualTo(400);
        }
    }

    /** AC4: the farm shop is shown separately from the restaurants, by its own setting. */
    @Nested
    class FarmShop {

        @Test
        void customersNotInvoicedComeAfterTheInvoicedAndAreMarked() throws Exception {
            weighing(farmShop, "2030-03-05", 3_000, "20.00");

            JsonNode march = totals("2030-03-01", "2030-03-31");

            JsonNode customers = march.get("customers");
            assertThat(customers).hasSize(3);
            assertThat(customers.get(0).get("customerId").asString()).isEqualTo(restaurantA);
            assertThat(customers.get(1).get("customerId").asString()).isEqualTo(restaurantB);
            assertThat(customers.get(2).get("customerId").asString()).isEqualTo(farmShop);
            assertThat(customers.get(0).get("invoiced").asBoolean()).isTrue();
            assertThat(customers.get(2).get("invoiced").asBoolean()).isFalse();
            assertThat(amount(customers.get(2).get("totals"))).isEqualByComparingTo("60.00");
            assertThat(amount(march.get("total"))).isEqualByComparingTo("60.00");
        }

        @Test
        void archivedCustomerIsOnlyListedWithWeighingsInThePeriod() throws Exception {
            weighing(restaurantB, "2030-03-05", 1_000, "20.00");
            assertThat(adminBrowser.post("/api/v1/customers/" + restaurantB + "/archive", "").statusCode())
                    .isEqualTo(200);

            assertThat(totals("2030-03-01", "2030-03-31").get("customers")).hasSize(3);
            assertThat(totals("2030-04-01", "2030-04-30").get("customers"))
                    .extracting(line -> line.get("customerId").asString())
                    .containsExactly(restaurantA, farmShop);
        }
    }

    /** AC7 and US-VE-03: weighings missing a price count in kg, not in kr. */
    @Nested
    class MissingPrice {

        @Test
        void missingPriceCountsInKgNotInKr() throws Exception {
            weighing(restaurantA, "2030-03-05", 1_000, "40.00");
            unpriced(restaurantA, "2030-03-06", 2_400, "MISSING");

            JsonNode a = lineOf(totals("2030-03-01", "2030-03-31"), restaurantA).get("totals");

            assertThat(a.get("netGrams").asLong()).isEqualTo(3_400);
            assertThat(amount(a)).isEqualByComparingTo("40.00");
            assertThat(a.get("missingPriceWeighings").asInt()).isEqualTo(1);
            assertThat(a.get("missingPriceGrams").asLong()).isEqualTo(2_400);
        }

        @Test
        void freeCountsZeroKrAndIsNotMissingAPrice() throws Exception {
            unpriced(restaurantA, "2030-03-06", 700, "FREE");

            JsonNode a = lineOf(totals("2030-03-01", "2030-03-31"), restaurantA).get("totals");

            assertThat(a.get("netGrams").asLong()).isEqualTo(700);
            assertThat(amount(a)).isEqualByComparingTo("0.00");
            assertThat(a.get("missingPriceWeighings").asInt()).isZero();
        }

        @Test
        void markingFreeFromTheOverviewIsShownInTheTotals() throws Exception {
            String missing = unpriced(restaurantA, "2030-03-06", 700, "MISSING");

            assertThat(adminBrowser.put("/api/v1/weighings/" + missing + "/free", "{\"free\":true}").statusCode())
                    .isEqualTo(200);

            JsonNode a = lineOf(totals("2030-03-01", "2030-03-31"), restaurantA).get("totals");
            assertThat(a.get("missingPriceWeighings").asInt()).isZero();
            assertThat(a.get("netGrams").asLong()).isEqualTo(700);
        }
    }

    /** AC6 and US-AU-04: only the administrator, and only the own organisation. */
    @Nested
    class Access {

        @Test
        void kitchenIsForbidden() throws Exception {
            assertThat(loggedIn(colleague(Role.KITCHEN)).get(marchQuery()).statusCode()).isEqualTo(403);
        }

        @Test
        void gardenerWithoutAdminIsForbidden() throws Exception {
            assertThat(loggedIn(colleague(Role.GARDENER)).get(marchQuery()).statusCode()).isEqualTo(403);
        }

        @Test
        void gardenerWhoIsAlsoAdminIsAllowed() throws Exception {
            assertThat(loggedIn(colleague(Role.GARDENER, Role.ADMIN)).get(marchQuery()).statusCode())
                    .isEqualTo(200);
        }

        @Test
        void notLoggedInIsUnauthorised() throws Exception {
            assertThat(new BrowserSession(port).get(marchQuery()).statusCode()).isEqualTo(401);
        }

        @Test
        void otherOrganisationsCustomersAndWeighingsAreNeverCounted() throws Exception {
            weighing(restaurantA, "2030-03-05", 1_000, "40.00");
            AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN);
            BrowserSession other = loggedIn(otherAdmin);

            JsonNode theirs = json.readTree(other.get(marchQuery()).body());

            assertThat(theirs.get("customers")).isEmpty();
            assertThat(theirs.get("total").get("netGrams").asLong()).isZero();
            assertThat(totals("2030-03-01", "2030-03-31").get("total").get("netGrams").asLong())
                    .isEqualTo(1_000);
        }
    }

    private static String marchQuery() {
        return TOTALS + "?from=2030-03-01&to=2030-03-31";
    }

    private JsonNode totals(String from, String to) throws Exception {
        HttpResponse<String> response = adminBrowser.get(TOTALS + "?from=" + from + "&to=" + to);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private static JsonNode lineOf(JsonNode totals, String customerId) {
        for (JsonNode line : totals.get("customers")) {
            if (line.get("customerId").asString().equals(customerId)) {
                return line;
            }
        }
        throw new AssertionError("No line for " + customerId);
    }

    private static BigDecimal amount(JsonNode totals) {
        return new BigDecimal(totals.get("amount").asString());
    }

    private String customer(String name, boolean invoiced) throws Exception {
        return idOf(adminBrowser.post(
                "/api/v1/customers", "{\"name\":\"" + name + "\",\"invoiced\":" + invoiced + "}"));
    }

    private void weighing(String customerId, String day, int netGrams, String pricePerKg) {
        insert(customerId, day, netGrams, new BigDecimal(pricePerKg), "PRICED");
    }

    private String unpriced(String customerId, String day, int netGrams, String status) {
        return insert(customerId, day, netGrams, null, status);
    }

    private String insert(String customerId, String day, int netGrams, BigDecimal pricePerKg, String status) {
        return jdbc.sql("""
                        INSERT INTO weighing (organisation_id, crop_id, customer_id, weighed_on, container_count,
                            tare_grams_each, gross_grams, net_grams, price_per_kg, price_status, created_by,
                            created_at, source)
                        VALUES (:organisation, :crop, :customer, :day, 0, 0, :grams, :grams, :price, :status,
                            :admin, now(), 'SCALE')
                        RETURNING id
                        """)
                .param("organisation", admin.getOrganisationId())
                .param("crop", UUID.fromString(kale))
                .param("customer", UUID.fromString(customerId))
                .param("day", LocalDate.parse(day))
                .param("grams", netGrams)
                .param("price", pricePerKg)
                .param("status", status)
                .param("admin", admin.getId())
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
