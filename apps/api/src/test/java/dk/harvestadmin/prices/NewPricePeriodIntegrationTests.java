package dk.harvestadmin.prices;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.FixedTime;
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
 * US-PR-06 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. The web app copies the previous period's prices and sends
 * the ones to save, so these tests send the prices directly. Roles and organisation scope follow
 * US-AU-04.
 *
 * <p>Today is Wednesday 17 July 2030 (week 29) in Danish time, and the new period starts in week 30.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@FixedTime(NewPricePeriodIntegrationTests.TODAY + "T08:00:00Z")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class NewPricePeriodIntegrationTests {

    static final String TODAY = "2030-07-17";
    private static final String PRICES = "/api/v1/crop-prices";
    private static final String NEW_PERIOD = PRICES + "/new-period";

    /** Sunday of week 29, the last day before the new period. */
    private static final String WEEK_29_SUNDAY = "2030-07-21";

    /** Monday of week 30, the first day of the new period. */
    private static final String WEEK_30_MONDAY = "2030-07-22";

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
    private String spinach;
    private String kale;

    @BeforeEach
    void logInWithSpinachAndKalePricedFromWeek20() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        String leaves = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        spinach = idOf(adminBrowser.post("/api/v1/crops", cropJson("Spinach", leaves)));
        kale = idOf(adminBrowser.post("/api/v1/crops", cropJson("Kale", leaves)));
        price(spinach, 20, "100");
        price(kale, 20, "40");
    }

    /** AC1: the copied prices apply to every crop from Monday of the new period's week. */
    @Nested
    class CopiedPrices {

        @Test
        void newPeriodGivesEveryCropItsPriceFromMondayOfTheWeek() throws Exception {
            HttpResponse<String> response =
                    adminBrowser.post(NEW_PERIOD, periodJson(30, entry(spinach, "120"), entry(kale, "40")));

            assertThat(response.statusCode()).as(response.body()).isEqualTo(201);
            JsonNode created = json.readTree(response.body());
            assertThat(created).hasSize(2);
            assertThat(created.get(0).get("cropId").asString()).isEqualTo(spinach);
            assertThat(created.get(0).get("validFrom").asString()).isEqualTo(WEEK_30_MONDAY);
            assertThat(created.get(0).get("pricePerKg").decimalValue()).isEqualByComparingTo("120");
            assertThat(created.get(0).has("validTo")).isFalse();
            assertThat(created.get(1).get("cropId").asString()).isEqualTo(kale);
            assertThat(created.get(1).get("pricePerKg").decimalValue()).isEqualByComparingTo("40");
        }

        @Test
        void cropLeftOutOfTheNewPeriodKeepsItsPrice() throws Exception {
            assertThat(adminBrowser.post(NEW_PERIOD, periodJson(30, entry(spinach, "120"))).statusCode())
                    .isEqualTo(201);

            List<JsonNode> kalePrices = pricesOf(kale);
            assertThat(kalePrices).hasSize(1);
            assertThat(kalePrices.get(0).has("validTo")).isFalse();
        }
    }

    /** AC2: each copied price follows the no-overlap rule of a single new price (US-PR-01 AC2, AC3). */
    @Nested
    class NoOverlap {

        @Test
        void newPeriodEndsEachPreviousPriceTheDayBefore() throws Exception {
            adminBrowser.post(NEW_PERIOD, periodJson(30, entry(spinach, "120"), entry(kale, "45")));

            for (String crop : List.of(spinach, kale)) {
                List<JsonNode> periods = pricesOf(crop);
                assertThat(periods).hasSize(2);
                assertThat(periods.get(0).get("validTo").asString()).isEqualTo(WEEK_29_SUNDAY);
                assertThat(periods.get(1).get("validFrom").asString()).isEqualTo(WEEK_30_MONDAY);
            }
        }

        @Test
        void newPeriodBeforeALaterPriceEndsTheDayBeforeIt() throws Exception {
            price(spinach, 35, "90");

            JsonNode created = json.readTree(adminBrowser
                    .post(NEW_PERIOD, periodJson(30, entry(spinach, "120")))
                    .body());

            assertThat(created.get(0).get("toWeek").asInt()).isEqualTo(34);
        }

        @Test
        void newPeriodWhereOneCropAlreadyHasAPriceFromTheWeekSavesNoPrice() throws Exception {
            price(kale, 30, "50");

            HttpResponse<String> response =
                    adminBrowser.post(NEW_PERIOD, periodJson(30, entry(spinach, "120"), entry(kale, "45")));

            assertThat(response.statusCode()).isEqualTo(409);
            assertThat(response.body()).contains(CropPriceService.OVERLAP);
            List<JsonNode> spinachPrices = pricesOf(spinach);
            assertThat(spinachPrices).hasSize(1);
            assertThat(spinachPrices.get(0).has("validTo")).isFalse();
            assertThat(pricesOf(kale).get(1).get("pricePerKg").decimalValue()).isEqualByComparingTo("50");
        }

        @Test
        void newPeriodWithTheSameCropTwiceIsRejected() throws Exception {
            assertThat(adminBrowser
                            .post(NEW_PERIOD, periodJson(30, entry(spinach, "120"), entry(spinach, "130")))
                            .statusCode())
                    .isEqualTo(400);
            assertThat(pricesOf(spinach)).hasSize(1);
        }

        @Test
        void newPeriodWithoutPricesOrWithAnInvalidPriceOrWeekIsRejected() throws Exception {
            assertThat(adminBrowser.post(NEW_PERIOD, periodJson(30)).statusCode()).isEqualTo(400);
            assertThat(adminBrowser
                            .post(NEW_PERIOD, periodJson(30, entry(spinach, "120"), entry(kale, "0")))
                            .statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser
                            .post(NEW_PERIOD, periodJson(30, entry(spinach, "12.345")))
                            .statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser
                            .post(NEW_PERIOD, periodJson(53, entry(spinach, "120")))
                            .statusCode())
                    .isEqualTo(400);
            assertThat(pricesOf(spinach)).hasSize(1);
            assertThat(pricesOf(kale)).hasSize(1);
        }
    }

    /** BR-04: a new period changes no weighing before it, and gives a missing price from its start. */
    @Nested
    class Weighings {

        private String restaurantA;

        @BeforeEach
        void createRestaurant() throws Exception {
            restaurantA = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant A\",\"invoiced\":true}"));
        }

        @Test
        void weighingsBeforeTheStartDateKeepTheirPrice() throws Exception {
            String today = registerAtScale(spinach, restaurantA);

            adminBrowser.post(NEW_PERIOD, periodJson(30, entry(spinach, "120")));

            assertThat(storedPrice(today)).isEqualByComparingTo("100");
        }

        @Test
        void weighingsMissingAPriceFromTheStartDateGetTheNewPrice() throws Exception {
            String missingInWeek30 = imported(spinach, restaurantA, LocalDate.parse(WEEK_30_MONDAY).plusDays(1));

            adminBrowser.post(NEW_PERIOD, periodJson(30, entry(spinach, "120")));

            assertThat(storedPrice(missingInWeek30)).isEqualByComparingTo("120");
        }
    }

    /** US-AU-04: only ADMIN starts a new price period. */
    @Nested
    class Roles {

        @Test
        void gardenerAndKitchenCannotStartANewPeriod() throws Exception {
            for (Role role : List.of(Role.GARDENER, Role.KITCHEN)) {
                BrowserSession browser = loggedIn(testUsers.createIn(admin.getOrganisationId(), "Colleague", role));

                assertThat(browser.post(NEW_PERIOD, periodJson(30, entry(spinach, "120"))).statusCode())
                        .as(role.name())
                        .isEqualTo(403);
            }
            assertThat(pricesOf(spinach)).hasSize(1);
        }

        @Test
        void newPeriodWithoutCsrfTokenIsRejected() throws Exception {
            assertThat(adminBrowser
                            .postWithCsrfHeader(NEW_PERIOD, periodJson(30, entry(spinach, "120")), null)
                            .statusCode())
                    .isEqualTo(403);
            assertThat(pricesOf(spinach)).hasSize(1);
        }
    }

    /** US-AU-04: a crop in another organisation is not found, and no price of the period is saved. */
    @Nested
    class OrganisationScope {

        @Test
        void cropInAnotherOrganisationAnswers404AndSavesNoPrice() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String othersCategory = idOf(otherAdmin.post("/api/v1/categories", "{\"name\":\"Roots\"}"));
            String othersCrop = idOf(otherAdmin.post("/api/v1/crops", cropJson("Chard", othersCategory)));

            HttpResponse<String> response =
                    adminBrowser.post(NEW_PERIOD, periodJson(30, entry(spinach, "120"), entry(othersCrop, "70")));

            assertThat(response.statusCode()).isEqualTo(404);
            assertThat(pricesOf(spinach)).hasSize(1);
            assertThat(list(otherAdmin)).isEmpty();
        }

        @Test
        void pricesOfANewPeriodAreNotListedInAnotherOrganisation() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));

            adminBrowser.post(NEW_PERIOD, periodJson(30, entry(spinach, "120")));

            assertThat(list(otherAdmin)).isEmpty();
        }
    }

    /** The crop's default prices, the oldest first. */
    private List<JsonNode> pricesOf(String cropId) throws Exception {
        List<JsonNode> ofCrop = new ArrayList<>();
        list(adminBrowser).forEach(price -> {
            if (price.get("cropId").asString().equals(cropId)) {
                ofCrop.add(price);
            }
        });
        return ofCrop;
    }

    private JsonNode list(BrowserSession browser) throws Exception {
        HttpResponse<String> response = browser.get(PRICES);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private void price(String cropId, int week, String pricePerKg) throws Exception {
        idOf(adminBrowser.post(
                PRICES,
                "{\"cropId\":\"" + cropId + "\",\"fromYear\":2030,\"fromWeek\":" + week + ",\"pricePerKg\":"
                        + pricePerKg + "}"));
    }

    private String registerAtScale(String cropId, String customerId) throws Exception {
        BrowserSession gardener =
                loggedIn(testUsers.createIn(admin.getOrganisationId(), "Test Gardener", Role.GARDENER));
        return idOf(gardener.post(
                "/api/v1/weighings",
                "{\"idempotencyKey\":\"" + UUID.randomUUID() + "\",\"cropId\":\"" + cropId + "\",\"customerId\":\""
                        + customerId + "\",\"grossGrams\":1000,\"weighedOn\":\"" + TODAY + "\"}"));
    }

    /** A weighing as the import stores a spreadsheet cell without a price (US-IM-01). */
    private String imported(String cropId, String customerId, LocalDate day) {
        return jdbc.sql("""
                        INSERT INTO weighing (organisation_id, crop_id, customer_id, weighed_on, container_count,
                            tare_grams_each, gross_grams, net_grams, price_status, created_by, created_at, source)
                        VALUES (:organisation, :crop, :customer, :day, 0, 0, 500, 500, 'MISSING', :admin, now(),
                            'SPREADSHEET')
                        RETURNING id
                        """)
                .param("organisation", admin.getOrganisationId())
                .param("crop", UUID.fromString(cropId))
                .param("customer", UUID.fromString(customerId))
                .param("day", day)
                .param("admin", admin.getId())
                .query(UUID.class)
                .single()
                .toString();
    }

    private BigDecimal storedPrice(String weighingId) {
        return jdbc.sql("SELECT price_per_kg FROM weighing WHERE id = :id")
                .param("id", UUID.fromString(weighingId))
                .query(BigDecimal.class)
                .single();
    }

    private static String entry(String cropId, String pricePerKg) {
        return "{\"cropId\":\"" + cropId + "\",\"pricePerKg\":" + pricePerKg + "}";
    }

    private static String periodJson(int week, String... entries) {
        return "{\"fromYear\":2030,\"fromWeek\":" + week + ",\"prices\":[" + String.join(",", entries) + "]}";
    }

    private static String cropJson(String name, String categoryId) {
        return "{\"name\":\"" + name + "\",\"categoryId\":\"" + categoryId + "\"}";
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
