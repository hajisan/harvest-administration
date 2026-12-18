package dk.harvestadmin.prices;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.AuthenticatedUser;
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
import java.util.Optional;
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
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-PR-03 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app: a customer's own price wins over the default price for that
 * customer only, and weighings get it as BR-04 says. Roles and organisation scope follow US-AU-04.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, CustomerPriceIntegrationTests.FixedClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CustomerPriceIntegrationTests {

    private static final String CUSTOMER_PRICES = "/api/v1/customer-prices";
    private static final String WEIGHINGS = "/api/v1/weighings";

    /** Wednesday of ISO week 31 in 2030. */
    private static final String TODAY = "2030-07-31";

    private static final LocalDate WEEK_20_MONDAY = LocalDate.parse("2030-05-13");
    private static final LocalDate WEEK_24_TUESDAY = LocalDate.parse("2030-06-11");
    private static final LocalDate WEEK_25_SUNDAY = LocalDate.parse("2030-06-23");
    private static final LocalDate WEEK_26_MONDAY = LocalDate.parse("2030-06-24");
    private static final LocalDate WEEK_29_TUESDAY = LocalDate.parse("2030-07-16");
    private static final LocalDate WEEK_30_MONDAY = LocalDate.parse("2030-07-22");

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
    private PriceLookupService lookup;

    @Autowired
    private JdbcClient jdbc;

    private AppUser admin;
    private BrowserSession adminBrowser;
    private BrowserSession gardenerBrowser;
    private String spinach;
    private String kale;
    private String restaurantA;
    private String restaurantB;
    private String farmShop;

    @BeforeEach
    void logInWithTwoCropsTwoRestaurantsAndAFarmShop() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardenerBrowser = loggedIn(colleague(Role.GARDENER));
        String leaves = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        spinach = idOf(adminBrowser.post("/api/v1/crops", cropJson("Spinach", leaves)));
        kale = idOf(adminBrowser.post("/api/v1/crops", cropJson("Kale", leaves)));
        restaurantA = customer(adminBrowser, "Restaurant A", true);
        restaurantB = customer(adminBrowser, "Restaurant B", true);
        farmShop = customer(adminBrowser, "Farm Shop", false);
    }

    /** AC1: one restaurant gets its own price, and the other keeps the shared price. */
    @Nested
    class OwnPriceForOneCustomer {

        @Test
        void customerPriceIsUsedForItsCustomerAndOthersKeepTheDefaultPrice() throws Exception {
            defaultPrice(spinach, 20, "100");

            HttpResponse<String> created =
                    adminBrowser.post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantB, 20, null, "120"));

            assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
            JsonNode price = json.readTree(created.body());
            assertThat(price.get("customerId").asString()).isEqualTo(restaurantB);
            assertThat(price.get("validFrom").asString()).isEqualTo(WEEK_20_MONDAY.toString());
            assertThat(price.has("validTo")).isFalse();
            assertThat(weighedToday(spinach, restaurantB).get("pricePerKg").decimalValue())
                    .isEqualByComparingTo("120");
            assertThat(weighedToday(spinach, restaurantA).get("pricePerKg").decimalValue())
                    .isEqualByComparingTo("100");
        }

        @Test
        void customerPriceWithoutALastWeekLastsUntilTheCustomersNextPrice() throws Exception {
            defaultPrice(spinach, 20, "100");
            String first = customerPrice(spinach, restaurantB, 20, null, "120");
            customerPrice(spinach, restaurantB, 30, null, "130");

            assertThat(json.readTree(adminBrowser.get(path(first)).body()).get("validTo").asString())
                    .isEqualTo(WEEK_30_MONDAY.minusDays(1).toString());
            assertThat(priceFor(spinach, restaurantB, WEEK_29_TUESDAY))
                    .contains(new ValidPrice(new BigDecimal("120.00"), ValidPrice.Source.CUSTOMER));
            assertThat(priceFor(spinach, restaurantB, LocalDate.parse("2031-12-31")))
                    .contains(new ValidPrice(new BigDecimal("130.00"), ValidPrice.Source.CUSTOMER));
        }

        @Test
        void customerPriceWithALastWeekGivesTheDefaultPriceBackAfterThatWeek() throws Exception {
            defaultPrice(spinach, 20, "100");

            JsonNode price = json.readTree(
                    adminBrowser.post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantB, 20, 25, "120")).body());

            assertThat(price.get("validTo").asString()).isEqualTo(WEEK_25_SUNDAY.toString());
            assertThat(price.get("toWeek").asInt()).isEqualTo(25);
            assertThat(priceFor(spinach, restaurantB, WEEK_25_SUNDAY))
                    .contains(new ValidPrice(new BigDecimal("120.00"), ValidPrice.Source.CUSTOMER));
            assertThat(priceFor(spinach, restaurantB, WEEK_26_MONDAY))
                    .contains(new ValidPrice(new BigDecimal("100.00"), ValidPrice.Source.DEFAULT));
        }

        @Test
        void customerPriceWithoutADefaultPriceGivesOtherCustomersNoPrice() throws Exception {
            customerPrice(spinach, restaurantB, 20, null, "120");

            assertThat(priceFor(spinach, restaurantB, WEEK_29_TUESDAY)).isPresent();
            assertThat(priceFor(spinach, restaurantA, WEEK_29_TUESDAY)).isEmpty();
        }

        @Test
        void lastWeekBeforeTheFirstOrWithoutItsYearIsRejected() throws Exception {
            assertThat(adminBrowser
                            .post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantB, 25, 20, "120"))
                            .statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser
                            .post(
                                    CUSTOMER_PRICES,
                                    "{\"cropId\":\"" + spinach + "\",\"customerId\":\"" + restaurantB
                                            + "\",\"fromYear\":2030,\"fromWeek\":20,\"toWeek\":25,\"pricePerKg\":120}")
                            .statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser
                            .post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantB, 20, null, "0"))
                            .statusCode())
                    .isEqualTo(400);
            assertThat(list(adminBrowser)).isEmpty();
        }

        @Test
        void correctingACustomerPriceKeepsItsPeriod() throws Exception {
            String id = customerPrice(spinach, restaurantB, 20, 25, "120");

            HttpResponse<String> changed = adminBrowser.put(path(id), "{\"pricePerKg\":125.5}");

            assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
            JsonNode price = json.readTree(changed.body());
            assertThat(price.get("pricePerKg").decimalValue()).isEqualByComparingTo("125.50");
            assertThat(price.get("validTo").asString()).isEqualTo(WEEK_25_SUNDAY.toString());
        }

        @Test
        void deletingACustomerPriceGivesItsPeriodBackToTheCustomersPriceBeforeOrTheDefaultPrice()
                throws Exception {
            defaultPrice(spinach, 20, "100");
            customerPrice(spinach, restaurantB, 20, null, "120");
            String later = customerPrice(spinach, restaurantB, 30, null, "130");

            assertThat(adminBrowser.delete(path(later)).statusCode()).isEqualTo(204);
            assertThat(priceFor(spinach, restaurantB, LocalDate.parse("2031-12-31")))
                    .contains(new ValidPrice(new BigDecimal("120.00"), ValidPrice.Source.CUSTOMER));

            String only = list(adminBrowser).get(0).get("id").asString();
            assertThat(adminBrowser.delete(path(only)).statusCode()).isEqualTo(204);
            assertThat(priceFor(spinach, restaurantB, WEEK_29_TUESDAY))
                    .contains(new ValidPrice(new BigDecimal("100.00"), ValidPrice.Source.DEFAULT));
        }
    }

    /** AC2: the farm shop, a customer that is not invoiced, can have its own price. */
    @Nested
    class FarmShop {

        @Test
        void farmShopPriceAppliesOnlyToFarmShopWeighings() throws Exception {
            defaultPrice(spinach, 20, "100");
            customerPrice(spinach, farmShop, 20, null, "60");

            assertThat(weighedToday(spinach, farmShop).get("pricePerKg").decimalValue())
                    .isEqualByComparingTo("60");
            assertThat(weighedToday(spinach, restaurantA).get("pricePerKg").decimalValue())
                    .isEqualByComparingTo("100");
            assertThat(weighedToday(spinach, restaurantB).get("pricePerKg").decimalValue())
                    .isEqualByComparingTo("100");
        }
    }

    /** AC3: the no-overlap rule from US-PR-01 holds per crop and customer. */
    @Nested
    class Overlap {

        @Test
        void overlappingCustomerPriceForTheSameCropAndCustomerIsRejectedWith409() throws Exception {
            customerPrice(spinach, restaurantB, 20, null, "120");

            HttpResponse<String> sameWeek =
                    adminBrowser.post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantB, 20, null, "130"));
            assertThat(sameWeek.statusCode()).isEqualTo(409);
            assertThat(sameWeek.body()).contains(CustomerPriceService.OVERLAP);

            customerPrice(spinach, restaurantB, 30, null, "130");
            HttpResponse<String> endsAfterTheNext =
                    adminBrowser.post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantB, 25, 32, "125"));
            assertThat(endsAfterTheNext.statusCode()).isEqualTo(409);
            assertThat(list(adminBrowser)).hasSize(2);
        }

        @Test
        void overlappingPeriodsAreRejectedByTheExclusionConstraint() {
            insertCustomerPrice(spinach, restaurantB, WEEK_20_MONDAY, null);

            assertThatThrownBy(() -> insertCustomerPrice(spinach, restaurantB, WEEK_29_TUESDAY, null))
                    .isInstanceOf(DataIntegrityViolationException.class)
                    .hasMessageContaining("customer_price_no_overlap");
        }

        @Test
        void samePeriodForAnotherCustomerOrCropIsAllowed() throws Exception {
            customerPrice(spinach, restaurantB, 20, null, "120");

            assertThat(adminBrowser
                            .post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantA, 20, null, "110"))
                            .statusCode())
                    .isEqualTo(201);
            assertThat(adminBrowser
                            .post(CUSTOMER_PRICES, customerPriceJson(kale, restaurantB, 20, null, "80"))
                            .statusCode())
                    .isEqualTo(201);
        }

        @Test
        void customerPriceMayOverlapTheDefaultPrice() throws Exception {
            defaultPrice(spinach, 20, "100");

            assertThat(adminBrowser
                            .post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantB, 20, null, "120"))
                            .statusCode())
                    .isEqualTo(201);
            assertThat(adminBrowser
                            .post("/api/v1/crop-prices", defaultPriceJson(spinach, 30, "105"))
                            .statusCode())
                    .isEqualTo(201);
        }
    }

    /** BR-04 and US-VE-03: a new price reaches only the weighings it covers that are missing one. */
    @Nested
    class WeighingsMissingAPrice {

        @Test
        void newCustomerPriceGivesThePriceOnlyToThatCustomersMissingWeighingsOnTheDaysItCovers()
                throws Exception {
            String covered = imported(spinach, restaurantB, WEEK_29_TUESDAY);
            String beforeItStarts = imported(spinach, restaurantB, WEEK_24_TUESDAY);
            String otherCustomer = imported(spinach, restaurantA, WEEK_29_TUESDAY);
            String otherCrop = imported(kale, restaurantB, WEEK_29_TUESDAY);
            String afterItEnds = weighedToday(spinach, restaurantB).get("id").asString();

            customerPrice(spinach, restaurantB, 25, 30, "120");

            assertThat(storedPrice(covered)).isEqualByComparingTo("120");
            assertThat(storedPrice(beforeItStarts)).isNull();
            assertThat(storedPrice(otherCustomer)).isNull();
            assertThat(storedPrice(otherCrop)).isNull();
            assertThat(storedPrice(afterItEnds)).isNull();
        }

        @Test
        void weighingsWithAPriceKeepTheirPrice() throws Exception {
            defaultPrice(spinach, 20, "100");
            String priced = weighedToday(spinach, restaurantB).get("id").asString();

            customerPrice(spinach, restaurantB, 31, null, "120");

            assertThat(storedPrice(priced)).isEqualByComparingTo("100");
        }

        @Test
        void newDefaultPriceSkipsAWeighingWhoseCustomerHasItsOwnPriceThatDay() throws Exception {
            customerPrice(spinach, restaurantB, 20, null, "120");
            String ownPriceThatDay = imported(spinach, restaurantB, WEEK_29_TUESDAY);
            String noOwnPrice = imported(spinach, restaurantA, WEEK_29_TUESDAY);

            defaultPrice(spinach, 20, "100");

            assertThat(storedPrice(ownPriceThatDay)).isNull();
            assertThat(storedPrice(noOwnPrice)).isEqualByComparingTo("100");
        }

        @Test
        void useValidPriceUsesTheCustomerPrice() throws Exception {
            defaultPrice(spinach, 20, "100");
            customerPrice(spinach, restaurantB, 20, null, "120");
            String imported = imported(spinach, restaurantB, WEEK_29_TUESDAY);

            HttpResponse<String> used = adminBrowser.post(WEIGHINGS + "/" + imported + "/valid-price", "");

            assertThat(used.statusCode()).as(used.body()).isEqualTo(200);
            assertThat(json.readTree(used.body()).get("pricePerKg").decimalValue()).isEqualByComparingTo("120");
            assertThat(storedPrice(imported)).isEqualByComparingTo("120");
        }
    }

    /** AC4: only administrators change customer prices, and kitchens never read them (US-AU-04). */
    @Nested
    class Roles {

        @Test
        void kitchenIsRejectedOnEveryCustomerPriceEndpoint() throws Exception {
            String id = customerPrice(spinach, restaurantB, 20, null, "120");
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(kitchen.get(CUSTOMER_PRICES).statusCode()).isEqualTo(403);
            assertThat(kitchen.get(path(id)).statusCode()).isEqualTo(403);
            assertCannotCreateChangeOrDelete(kitchen, id);
        }

        @Test
        void gardenerWithoutAdminCanReadButNotCreateChangeOrDeleteCustomerPrices() throws Exception {
            String id = customerPrice(spinach, restaurantB, 20, null, "120");

            assertThat(list(gardenerBrowser)).hasSize(1);
            assertThat(gardenerBrowser.get(path(id)).statusCode()).isEqualTo(200);
            assertCannotCreateChangeOrDelete(gardenerBrowser, id);
        }

        @Test
        void anonymousUserIsRejected() throws Exception {
            assertThat(new BrowserSession(port).get(CUSTOMER_PRICES).statusCode()).isEqualTo(401);
        }

        private void assertCannotCreateChangeOrDelete(BrowserSession browser, String id) throws Exception {
            assertThat(browser.post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantA, 20, null, "1"))
                            .statusCode())
                    .isEqualTo(403);
            assertThat(browser.put(path(id), "{\"pricePerKg\":1}").statusCode()).isEqualTo(403);
            assertThat(browser.delete(path(id)).statusCode()).isEqualTo(403);
            JsonNode prices = list(adminBrowser);
            assertThat(prices).hasSize(1);
            assertThat(prices.get(0).get("pricePerKg").decimalValue()).isEqualByComparingTo("120");
        }
    }

    /** AC4: data from another organisation is never listed and answers 404 (US-AU-04). */
    @Nested
    class OrganisationScope {

        @Test
        void customerPriceInAnotherOrganisationIsNotListedAndAnswers404ById() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String othersCrop = crop(otherAdmin, "Chard");
            String othersCustomer = customer(otherAdmin, "Restaurant C", true);
            String theirs = idOf(
                    otherAdmin.post(CUSTOMER_PRICES, customerPriceJson(othersCrop, othersCustomer, 20, null, "70")));
            String ours = customerPrice(spinach, restaurantB, 20, null, "120");

            assertThat(ids(list(adminBrowser))).containsExactly(ours);
            assertThat(adminBrowser.get(path(theirs)).statusCode()).isEqualTo(404);
            assertThat(adminBrowser.put(path(theirs), "{\"pricePerKg\":1}").statusCode())
                    .isEqualTo(404);
            assertThat(adminBrowser.delete(path(theirs)).statusCode()).isEqualTo(404);
            assertThat(ids(list(otherAdmin))).containsExactly(theirs);
        }

        @Test
        void cropOrCustomerInAnotherOrganisationAnswers404() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String othersCrop = crop(otherAdmin, "Chard");
            String othersCustomer = customer(otherAdmin, "Restaurant C", true);

            assertThat(adminBrowser
                            .post(CUSTOMER_PRICES, customerPriceJson(othersCrop, restaurantB, 20, null, "120"))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(adminBrowser
                            .post(CUSTOMER_PRICES, customerPriceJson(spinach, othersCustomer, 20, null, "120"))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(list(adminBrowser)).isEmpty();
        }

        @Test
        void archivedCustomerCannotGetANewPrice() throws Exception {
            assertThat(adminBrowser
                            .post("/api/v1/customers/" + restaurantB + "/archive", "")
                            .statusCode())
                    .isEqualTo(200);

            assertThat(adminBrowser
                            .post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantB, 20, null, "120"))
                            .statusCode())
                    .isEqualTo(409);
        }
    }

    /** The lookup as weighing calls it, with the admin logged in for {@code @PreAuthorize}. */
    private Optional<ValidPrice> priceFor(String cropId, String customerId, LocalDate day) {
        AuthenticatedUser user = TestUsers.authenticated(admin);
        SecurityContextHolder.getContext()
                .setAuthentication(UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities()));
        try {
            return lookup.priceFor(user, UUID.fromString(cropId), UUID.fromString(customerId), day);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    /** A weighing of 1,000 g registered today in Vejning, as the gardener does it. */
    private JsonNode weighedToday(String cropId, String customerId) throws Exception {
        HttpResponse<String> created = gardenerBrowser.post(
                WEIGHINGS,
                "{\"idempotencyKey\":\"" + UUID.randomUUID() + "\",\"cropId\":\"" + cropId + "\",\"customerId\":\"" + customerId
                        + "\",\"grossGrams\":1000,\"weighedOn\":\"" + TODAY + "\"}");
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json.readTree(created.body());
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

    private void insertCustomerPrice(String cropId, String customerId, LocalDate from, LocalDate to) {
        jdbc.sql("""
                        INSERT INTO customer_price (organisation_id, crop_id, customer_id, valid_from, valid_to,
                            price_per_kg)
                        VALUES (:organisation, :crop, :customer, :from, :to, 120)
                        """)
                .param("organisation", admin.getOrganisationId())
                .param("crop", UUID.fromString(cropId))
                .param("customer", UUID.fromString(customerId))
                .param("from", from)
                .param("to", to)
                .update();
    }

    /** The price copied onto the weighing, or {@code null} while it is missing one. */
    private BigDecimal storedPrice(String weighingId) {
        return jdbc.sql("SELECT price_per_kg FROM weighing WHERE id = :id")
                .param("id", UUID.fromString(weighingId))
                .query((row, number) -> row.getBigDecimal(1))
                .list()
                .getFirst();
    }

    private void defaultPrice(String cropId, int week, String pricePerKg) throws Exception {
        idOf(adminBrowser.post("/api/v1/crop-prices", defaultPriceJson(cropId, week, pricePerKg)));
    }

    private String customerPrice(String cropId, String customerId, int fromWeek, Integer toWeek, String pricePerKg)
            throws Exception {
        return idOf(adminBrowser.post(
                CUSTOMER_PRICES, customerPriceJson(cropId, customerId, fromWeek, toWeek, pricePerKg)));
    }

    private String customer(BrowserSession browser, String name, boolean invoiced) throws Exception {
        return idOf(browser.post("/api/v1/customers", "{\"name\":\"" + name + "\",\"invoiced\":" + invoiced + "}"));
    }

    /** A crop in the browser's organisation, with a category of its own. */
    private String crop(BrowserSession browser, String name) throws Exception {
        String category = idOf(browser.post("/api/v1/categories", "{\"name\":\"Category for " + name + "\"}"));
        return idOf(browser.post("/api/v1/crops", cropJson(name, category)));
    }

    private JsonNode list(BrowserSession browser) throws Exception {
        HttpResponse<String> response = browser.get(CUSTOMER_PRICES);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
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

    private static List<String> ids(JsonNode list) {
        List<String> ids = new ArrayList<>();
        list.forEach(price -> ids.add(price.get("id").asString()));
        return ids;
    }

    private static String path(String id) {
        return CUSTOMER_PRICES + "/" + id;
    }

    private static String customerPriceJson(
            String cropId, String customerId, int fromWeek, Integer toWeek, String pricePerKg) {
        String to = toWeek == null ? "" : ",\"toYear\":2030,\"toWeek\":" + toWeek;
        return "{\"cropId\":\"" + cropId + "\",\"customerId\":\"" + customerId + "\",\"fromYear\":2030,\"fromWeek\":"
                + fromWeek + to + ",\"pricePerKg\":" + pricePerKg + "}";
    }

    private static String defaultPriceJson(String cropId, int week, String pricePerKg) {
        return "{\"cropId\":\"" + cropId + "\",\"fromYear\":2030,\"fromWeek\":" + week + ",\"pricePerKg\":"
                + pricePerKg + "}";
    }

    private static String cropJson(String name, String categoryId) {
        return "{\"name\":\"" + name + "\",\"categoryId\":\"" + categoryId + "\"}";
    }
}
