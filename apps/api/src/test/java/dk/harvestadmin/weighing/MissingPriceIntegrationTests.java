package dk.harvestadmin.weighing;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-VE-03 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 *
 * <p>Today is Wednesday 31 July 2030 (week 31) in Danish time. Weighings from earlier weeks are
 * inserted as imported from the spreadsheet (US-IM-01), because the scale only takes today and
 * yesterday.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, MissingPriceIntegrationTests.FixedClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class MissingPriceIntegrationTests {

    private static final String WEIGHINGS = "/api/v1/weighings";
    private static final String MISSING = WEIGHINGS + "/missing-price";
    private static final String TODAY = "2030-07-31";
    private static final LocalDate WEEK_29_TUESDAY = LocalDate.parse("2030-07-16");
    private static final LocalDate WEEK_30_TUESDAY = LocalDate.parse("2030-07-23");

    @TestConfiguration
    static class FixedClock {

        @Bean
        @Primary
        Clock fixedClock() {
            return Clock.fixed(Instant.parse(TODAY + "T08:00:00Z"), ZoneId.of("Europe/Copenhagen"));
        }
    }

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
    private BrowserSession gardenerBrowser;
    private String spinach;
    private String kale;
    private String restaurantA;
    private String restaurantB;

    @BeforeEach
    void logInWithSpinachKaleAndTwoRestaurants() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardenerBrowser = loggedIn(testUsers.createIn(admin.getOrganisationId(), "Test Gardener", Role.GARDENER));
        String leaves = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        spinach = idOf(adminBrowser.post("/api/v1/crops", cropJson("Spinach", leaves)));
        kale = idOf(adminBrowser.post("/api/v1/crops", cropJson("Kale", leaves)));
        restaurantA = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant A\",\"invoiced\":true}"));
        restaurantB = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant B\",\"invoiced\":true}"));
    }

    /** AC1: the list of missing prices, grouped by crop. */
    @Nested
    class ListOfMissingPrices {

        @Test
        void groupsWeighingsMissingAPriceByCropWithCustomerDateAndNetWeight() throws Exception {
            String today = registerAtScale(spinach, restaurantA, 1_000);
            String imported = imported(spinach, restaurantB, WEEK_29_TUESDAY, 2_350);
            String kaleImported = imported(kale, restaurantA, WEEK_30_TUESDAY, 800);

            JsonNode crops = missingPrices();

            assertThat(crops).hasSize(2);
            JsonNode spinachGroup = crops.get(0);
            assertThat(spinachGroup.get("cropId").asString()).isEqualTo(spinach);
            assertThat(spinachGroup.get("weighings")).hasSize(2);
            JsonNode oldest = spinachGroup.get("weighings").get(0);
            assertThat(oldest.get("id").asString()).isEqualTo(imported);
            assertThat(oldest.get("customerId").asString()).isEqualTo(restaurantB);
            assertThat(oldest.get("weighedOn").asString()).isEqualTo("2030-07-16");
            assertThat(oldest.get("netGrams").asInt()).isEqualTo(2_350);
            assertThat(spinachGroup.get("weighings").get(1).get("id").asString()).isEqualTo(today);
            assertThat(crops.get(1).get("cropId").asString()).isEqualTo(kale);
            assertThat(crops.get(1).get("weighings").get(0).get("id").asString()).isEqualTo(kaleImported);
        }

        @Test
        void weighingsWithAPriceOrMarkedFreeAreNotListed() throws Exception {
            price(kale, 31, "40.00");
            registerAtScale(kale, restaurantA, 1_000);
            String free = registerAtScale(spinach, restaurantA, 500);
            setFree(free, true);

            assertThat(missingPrices()).isEmpty();
        }
    }

    /** AC2 and BR-04: a new price is given to the crop's weighings missing one on the days it covers. */
    @Nested
    class SetPrice {

        @Test
        void newPriceGivesTheWeighingsMissingAPriceFromItsWeekThePrice() throws Exception {
            String weekBefore = imported(spinach, restaurantA, WEEK_30_TUESDAY, 1_000);
            String today = registerAtScale(spinach, restaurantB, 1_390);

            price(spinach, 31, "38.00");

            JsonNode priced = weighingOnToday(today);
            assertThat(priced.get("priceStatus").asString()).isEqualTo("PRICED");
            assertThat(priced.get("pricePerKg").decimalValue()).isEqualByComparingTo("38.00");
            assertThat(priced.get("amount").decimalValue()).isEqualByComparingTo("52.82");
            assertThat(idsMissingAPrice()).containsExactly(weekBefore);
        }

        @Test
        void importedWeighingsGetThePriceTheSameWay() throws Exception {
            String imported = imported(spinach, restaurantA, WEEK_29_TUESDAY, 2_350);

            price(spinach, 29, "32.00");

            assertThat(idsMissingAPrice()).doesNotContain(imported);
            assertThat(storedPrice(imported)).isEqualByComparingTo("32.00");
        }

        @Test
        void newPriceEndsTheDayBeforeALaterPriceAndOnlyCoversItsOwnDays() throws Exception {
            String week29 = imported(spinach, restaurantA, WEEK_29_TUESDAY, 1_000);
            String week30 = imported(spinach, restaurantA, WEEK_30_TUESDAY, 1_000);
            price(spinach, 30, "45.00");

            String earlier = price(spinach, 29, "40.00");

            JsonNode earlierPrice = json.readTree(adminBrowser.get("/api/v1/crop-prices/" + earlier).body());
            assertThat(earlierPrice.get("validTo").asString()).isEqualTo("2030-07-21");
            assertThat(storedPrice(week29)).isEqualByComparingTo("40.00");
            assertThat(storedPrice(week30)).isEqualByComparingTo("45.00");
        }

        @Test
        void weighingsWithAPriceKeepTheirPrice() throws Exception {
            price(spinach, 30, "40.00");
            String today = registerAtScale(spinach, restaurantA, 1_000);

            price(spinach, 31, "50.00");

            assertThat(weighingOnToday(today).get("pricePerKg").decimalValue()).isEqualByComparingTo("40.00");
        }

        @Test
        void freeWeighingsStayFreeWhenAPriceIsCreated() throws Exception {
            String free = registerAtScale(spinach, restaurantA, 1_000);
            setFree(free, true);

            price(spinach, 31, "50.00");

            JsonNode stillFree = weighingOnToday(free);
            assertThat(stillFree.get("priceStatus").asString()).isEqualTo("FREE");
            assertThat(stillFree.get("amount").decimalValue()).isEqualByComparingTo("0.00");
        }

        @Test
        void usesThePriceAlreadyValidOnTheWeighingsDay() throws Exception {
            price(spinach, 29, "36.00");
            // Imported after the price, as a spreadsheet row without a price in a week where another
            // row of the crop had one.
            String imported = imported(spinach, restaurantA, WEEK_30_TUESDAY, 2_000);

            HttpResponse<String> response = adminBrowser.post(WEIGHINGS + "/" + imported + "/valid-price", "");

            assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
            JsonNode priced = json.readTree(response.body());
            assertThat(priced.get("priceStatus").asString()).isEqualTo("PRICED");
            assertThat(priced.get("pricePerKg").decimalValue()).isEqualByComparingTo("36.00");
            assertThat(priced.get("amount").decimalValue()).isEqualByComparingTo("72.00");
            assertThat(missingPrices()).isEmpty();
        }

        @Test
        void validPriceWithoutAPriceOnTheDayOrForAWeighingWithAPriceIsAConflict() throws Exception {
            String missing = imported(spinach, restaurantA, WEEK_29_TUESDAY, 1_000);
            HttpResponse<String> noPrice = adminBrowser.post(WEIGHINGS + "/" + missing + "/valid-price", "");
            assertThat(noPrice.statusCode()).isEqualTo(409);
            assertThat(json.readTree(noPrice.body()).get("detail").asString())
                    .isEqualTo(WeighingService.NO_VALID_PRICE);

            price(spinach, 29, "36.00");
            assertThat(adminBrowser
                            .post(WEIGHINGS + "/" + missing + "/valid-price", "")
                            .statusCode())
                    .isEqualTo(409);
        }
    }

    /** AC3: a weighing free on purpose counts as 0 kr. and leaves the list. */
    @Nested
    class MarkFree {

        @Test
        void markedFreeCountsZeroAndLeavesTheList() throws Exception {
            String sample = registerAtScale(spinach, restaurantA, 300);

            JsonNode free = setFree(sample, true);

            assertThat(free.get("priceStatus").asString()).isEqualTo("FREE");
            assertThat(free.get("amount").decimalValue()).isEqualByComparingTo("0.00");
            assertThat(free.has("pricePerKg")).isFalse();
            assertThat(missingPrices()).isEmpty();
        }

        @Test
        void undoingFreeMakesItMissingAPriceAgain() throws Exception {
            String sample = registerAtScale(spinach, restaurantA, 300);
            setFree(sample, true);

            JsonNode undone = setFree(sample, false);

            assertThat(undone.get("priceStatus").asString()).isEqualTo("MISSING");
            assertThat(idsMissingAPrice()).containsExactly(sample);
        }

        @Test
        void weighingWithAPriceCannotBeMarkedFree() throws Exception {
            price(spinach, 31, "40.00");
            String priced = registerAtScale(spinach, restaurantA, 1_000);

            HttpResponse<String> response = adminBrowser.put(WEIGHINGS + "/" + priced + "/free", "{\"free\":true}");

            assertThat(response.statusCode()).isEqualTo(409);
            assertThat(json.readTree(response.body()).get("detail").asString()).isEqualTo(Weighing.HAS_PRICE);
            assertThat(weighingOnToday(priced).get("priceStatus").asString()).isEqualTo("PRICED");
        }

        @Test
        void withoutTheFieldItIsRejected() throws Exception {
            String sample = registerAtScale(spinach, restaurantA, 300);

            assertThat(adminBrowser.put(WEIGHINGS + "/" + sample + "/free", "{}").statusCode()).isEqualTo(400);
        }
    }

    /** AC5 and US-AU-04: only the administrator resolves prices, and only in their own organisation. */
    @Nested
    class Access {

        @Test
        void kitchenAndGardenerWithoutAdminCannotListMarkFreeOrSetAPrice() throws Exception {
            String missing = registerAtScale(spinach, restaurantA, 1_000);
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            for (BrowserSession notAdmin : new BrowserSession[] {kitchen, gardenerBrowser}) {
                assertThat(notAdmin.get(MISSING).statusCode()).isEqualTo(403);
                assertThat(notAdmin.put(WEIGHINGS + "/" + missing + "/free", "{\"free\":true}").statusCode())
                        .isEqualTo(403);
                assertThat(notAdmin.post(WEIGHINGS + "/" + missing + "/valid-price", "").statusCode())
                        .isEqualTo(403);
                assertThat(notAdmin.post("/api/v1/crop-prices", priceJson(spinach, 31, "40.00")).statusCode())
                        .isEqualTo(403);
            }
            assertThat(idsMissingAPrice()).containsExactly(missing);
        }

        @Test
        void notLoggedInIsRejected() throws Exception {
            assertThat(new BrowserSession(port).get(MISSING).statusCode()).isEqualTo(401);
        }

        @Test
        void weighingInAnotherOrganisationIsNotFoundAndNeverListed() throws Exception {
            String ours = registerAtScale(spinach, restaurantA, 1_000);
            AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN);
            BrowserSession other = loggedIn(otherAdmin);

            assertThat(other.put(WEIGHINGS + "/" + ours + "/free", "{\"free\":true}").statusCode())
                    .isEqualTo(404);
            assertThat(other.post(WEIGHINGS + "/" + ours + "/valid-price", "").statusCode())
                    .isEqualTo(404);
            HttpResponse<String> list = other.get(MISSING);
            assertThat(list.statusCode()).isEqualTo(200);
            assertThat(json.readTree(list.body())).isEmpty();
            assertThat(idsMissingAPrice()).containsExactly(ours);
        }

        @Test
        void priceInAnotherOrganisationDoesNotReachOurWeighings() throws Exception {
            String ours = registerAtScale(spinach, restaurantA, 1_000);
            AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN);
            BrowserSession other = loggedIn(otherAdmin);
            String category = idOf(other.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
            String otherSpinach = idOf(other.post("/api/v1/crops", cropJson("Spinach", category)));

            assertThat(other.post("/api/v1/crop-prices", priceJson(otherSpinach, 31, "40.00")).statusCode())
                    .isEqualTo(201);

            assertThat(idsMissingAPrice()).containsExactly(ours);
        }
    }

    private JsonNode missingPrices() throws Exception {
        HttpResponse<String> response = adminBrowser.get(MISSING);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private List<String> idsMissingAPrice() throws Exception {
        List<String> ids = new ArrayList<>();
        for (JsonNode crop : missingPrices()) {
            for (JsonNode weighing : crop.get("weighings")) {
                ids.add(weighing.get("id").asString());
            }
        }
        return ids;
    }

    private JsonNode setFree(String weighingId, boolean free) throws Exception {
        HttpResponse<String> response =
                adminBrowser.put(WEIGHINGS + "/" + weighingId + "/free", "{\"free\":" + free + "}");
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private String registerAtScale(String cropId, String customerId, int grossGrams) throws Exception {
        return idOf(gardenerBrowser.post(
                WEIGHINGS,
                "{\"idempotencyKey\":\"" + UUID.randomUUID() + "\",\"cropId\":\"" + cropId + "\",\"customerId\":\"" + customerId + "\",\"grossGrams\":" + grossGrams
                        + ",\"weighedOn\":\"" + TODAY + "\"}"));
    }

    private JsonNode weighingOnToday(String id) throws Exception {
        HttpResponse<String> response = gardenerBrowser.get(WEIGHINGS + "?day=" + TODAY);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        for (JsonNode weighing : json.readTree(response.body())) {
            if (weighing.get("id").asString().equals(id)) {
                return weighing;
            }
        }
        throw new AssertionError("No weighing " + id + " today");
    }

    /** A weighing as the import stores a spreadsheet cell without a price (US-IM-01). */
    private String imported(String cropId, String customerId, LocalDate day, int netGrams) {
        return jdbc.sql("""
                        INSERT INTO weighing (organisation_id, crop_id, customer_id, weighed_on, container_count,
                            tare_grams_each, gross_grams, net_grams, price_status, created_by, created_at, source)
                        VALUES (:organisation, :crop, :customer, :day, 0, 0, :grams, :grams, 'MISSING', :admin, now(),
                            'SPREADSHEET')
                        RETURNING id
                        """)
                .param("organisation", admin.getOrganisationId())
                .param("crop", UUID.fromString(cropId))
                .param("customer", UUID.fromString(customerId))
                .param("day", day)
                .param("grams", netGrams)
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

    /** A default price for the crop from Monday of the week in 2030. */
    private String price(String cropId, int week, String pricePerKg) throws Exception {
        return idOf(adminBrowser.post("/api/v1/crop-prices", priceJson(cropId, week, pricePerKg)));
    }

    private static String priceJson(String cropId, int week, String pricePerKg) {
        return "{\"cropId\":\"" + cropId + "\",\"fromYear\":2030,\"fromWeek\":" + week + ",\"pricePerKg\":"
                + pricePerKg + "}";
    }

    private static String cropJson(String name, String categoryId) {
        return "{\"name\":\"" + name + "\",\"categoryId\":\"" + categoryId + "\"}";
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
