package dk.harvestadmin.orders;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import dk.harvestadmin.prices.CustomerDayPrices;
import dk.harvestadmin.prices.PriceLookupService;
import dk.harvestadmin.prices.ValidPrice;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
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
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-PR-02 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 *
 * <p>Today is Wednesday 31 July 2030 in Danish time, in week 31. Weeks 31 and 32 have a plan with
 * "Spinach" and "Kale". Spinach costs 100 kr. per kg for every customer from week 31. Kitchen A
 * orders for Restaurant A and kitchen B for Restaurant B.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, KitchenPriceIntegrationTests.FixedClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class KitchenPriceIntegrationTests {

    private static final String WEEK_31 = "/api/v1/orders/weeks/2030/31";
    private static final String WEEK_32 = "/api/v1/orders/weeks/2030/32";
    private static final LocalDate MONDAY = LocalDate.of(2030, 7, 29);
    private static final LocalDate WEDNESDAY = LocalDate.of(2030, 7, 31);
    private static final LocalDate THURSDAY = LocalDate.of(2030, 8, 1);
    private static final LocalDate SATURDAY = LocalDate.of(2030, 8, 3);
    private static final String CROP_PRICES = "/api/v1/crop-prices";
    private static final String CUSTOMER_PRICES = "/api/v1/customer-prices";

    @TestConfiguration
    static class FixedClock {

        @Bean
        @Primary
        Clock fixedClock() {
            return Clock.fixed(Instant.parse("2030-07-31T08:00:00Z"), ZoneId.of("Europe/Copenhagen"));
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

    @Autowired
    private PriceLookupService lookup;

    private AppUser admin;
    private AppUser kitchenAUser;
    private BrowserSession adminBrowser;
    private BrowserSession kitchenA;
    private BrowserSession kitchenB;
    private String restaurantA;
    private String restaurantB;
    private String crate;
    private String spinach;
    private String kale;
    private String spinachItem31;

    @BeforeEach
    void planWeeks31And32AndPriceSpinach() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        BrowserSession gardener = loggedIn(colleague("Test Gardener", Role.GARDENER));
        restaurantA = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant A\",\"invoiced\":true}"));
        restaurantB = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant B\",\"invoiced\":true}"));
        kitchenAUser = kitchenOf(restaurantA, "Kitchen A");
        kitchenA = loggedIn(kitchenAUser);
        kitchenB = loggedIn(kitchenOf(restaurantB, "Kitchen B"));

        crate = idOf(adminBrowser.post(
                "/api/v1/containers", "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":900}"));
        String leaves = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        spinach = crop(adminBrowser, leaves, "Spinach", crate);
        kale = crop(adminBrowser, leaves, "Kale", crate);

        String plan31 = idOf(gardener.post("/api/v1/harvest-plans", "{\"isoYear\":2030,\"isoWeek\":31}"));
        spinachItem31 = planItem(gardener, plan31, spinach);
        planItem(gardener, plan31, kale);
        // Week 32's plan starts as a copy of week 31's, with the same crops.
        idOf(gardener.post("/api/v1/harvest-plans", "{\"isoYear\":2030,\"isoWeek\":32}"));
        idOf(adminBrowser.post(CROP_PRICES, defaultPriceJson(spinach, 31, "100")));
    }

    /** AC1 and AC3: each kitchen sees the price that applies to its own customer on each day. */
    @Nested
    class OwnPrices {

        /** AC1 and AC3. */
        @Test
        void kitchenASeesItsCustomerPriceAndKitchenBTheDefaultPriceForTheSameCropAndWeek() throws Exception {
            idOf(adminBrowser.post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantA, 31, null, "120")));

            assertThat(dayPrices(week(kitchenA, WEEK_31), spinach)).containsOnly("120.00");
            assertThat(dayPrices(week(kitchenB, WEEK_31), spinach)).containsOnly("100.00");
        }

        /** AC1: one price per order day, Monday to Saturday. */
        @Test
        void everyOrderDayHasItsOwnPrice() throws Exception {
            JsonNode prices = crop(week(kitchenA, WEEK_31), spinach).get("prices");

            assertThat(prices).hasSize(6);
            assertThat(prices.get(0).get("date").asString()).isEqualTo(MONDAY.toString());
            assertThat(prices.get(5).get("date").asString()).isEqualTo(SATURDAY.toString());
        }

        /** The price applies on the delivery day, not today. */
        @Test
        void thePriceIsTheDeliveryDaysNotTodays() throws Exception {
            idOf(adminBrowser.post(CROP_PRICES, defaultPriceJson(spinach, 32, "110")));

            assertThat(dayPrices(week(kitchenB, WEEK_31), spinach)).containsOnly("100.00");
            assertThat(dayPrices(week(kitchenB, WEEK_32), spinach)).containsOnly("110.00");
        }

        /** US-PR-03: after an own price's last week the kitchen pays the default price again. */
        @Test
        void afterTheOwnPricesLastWeekTheKitchenHasTheDefaultPrice() throws Exception {
            idOf(adminBrowser.post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantA, 31, 31, "120")));

            assertThat(dayPrices(week(kitchenA, WEEK_31), spinach)).containsOnly("120.00");
            assertThat(dayPrices(week(kitchenA, WEEK_32), spinach)).containsOnly("100.00");
        }

        /**
         * AC1: the days from a change during the week have the new price. The app starts every price
         * on a Monday, so the periods are written straight to the database to check the API.
         */
        @Test
        void theDaysFromAChangeDuringTheWeekHaveTheNewPrice() throws Exception {
            insertDefaultPrice(kale, THURSDAY, "90");
            insertCustomerPrice(spinach, restaurantA, THURSDAY, "130");

            JsonNode weekA = week(kitchenA, WEEK_31);
            assertThat(dayPrices(weekA, spinach)).containsExactly("100.00", "100.00", "100.00", "130.00", "130.00", "130.00");
            assertThat(dayPrices(weekA, kale)).containsExactly(null, null, null, "90.00", "90.00", "90.00");
            assertThat(dayPrices(week(kitchenB, WEEK_31), spinach)).containsOnly("100.00");
        }

        /** No price is no price: the field is left out, never 0. */
        @Test
        void aCropWithoutAPriceHasNoPriceOnAnyDay() throws Exception {
            JsonNode prices = crop(week(kitchenA, WEEK_31), kale).get("prices");

            assertThat(prices).hasSize(6);
            prices.forEach(day -> assertThat(day.has("pricePerKg")).as(day.toString()).isFalse());
        }

        /** AC3: the other kitchen's own price is in neither the week nor the answer to saving a cell. */
        @Test
        void kitchenNeverSeesAnotherCustomersPrice() throws Exception {
            idOf(adminBrowser.post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantB, 31, null, "137.35")));

            HttpResponse<String> weekA = kitchenA.get(WEEK_31);
            HttpResponse<String> saved = kitchenA.put(
                    "/api/v1/orders/items/" + spinachItem31 + "/days/" + THURSDAY,
                    "{\"lines\":[{\"containerCount\":1,\"containerId\":\"" + crate + "\"}]}");

            assertThat(saved.statusCode()).as(saved.body()).isEqualTo(200);
            assertThat(weekA.body()).doesNotContain("137.35");
            assertThat(saved.body()).doesNotContain("137.35");
            assertThat(dayPrices(json.readTree(saved.body()), spinach)).containsOnly("100.00");
            assertThat(dayPrices(week(kitchenB, WEEK_31), spinach)).containsOnly("137.35");
        }

        /** The week's lookup gives the same price on every day as priceFor, which weighing uses. */
        @Test
        void kitchenPricesAreTheSameAsPriceForOnEveryDay() throws Exception {
            idOf(adminBrowser.post(CUSTOMER_PRICES, customerPriceJson(kale, restaurantA, 31, null, "85")));
            insertCustomerPrice(spinach, restaurantA, THURSDAY, "130");
            Set<UUID> crops = Set.of(UUID.fromString(spinach), UUID.fromString(kale));

            CustomerDayPrices week = as(kitchenAUser, () -> lookup.kitchenPrices(
                    TestUsers.authenticated(kitchenAUser), crops, MONDAY, SATURDAY));

            for (UUID crop : crops) {
                for (LocalDate day = MONDAY; !day.isAfter(SATURDAY); day = day.plusDays(1)) {
                    LocalDate onDay = day;
                    Optional<BigDecimal> priceFor = as(admin, () -> lookup.priceFor(
                                    TestUsers.authenticated(admin), crop, UUID.fromString(restaurantA), onDay))
                            .map(ValidPrice::pricePerKg);
                    assertThat(week.pricePerKgOn(crop, day)).as(crop + " " + day).isEqualTo(priceFor);
                }
            }
        }
    }

    /** AC2: prices are read only for kitchens, and they cannot read customer prices at all (US-PR-03). */
    @Nested
    class ReadOnly {

        @Test
        void kitchenCannotCreateChangeOrDeleteADefaultPrice() throws Exception {
            String price = json.readTree(adminBrowser.get(CROP_PRICES).body()).get(0).get("id").asString();

            assertThat(kitchenA.post(CROP_PRICES, defaultPriceJson(spinach, 33, "1")).statusCode()).isEqualTo(403);
            assertThat(kitchenA.put(CROP_PRICES + "/" + price, "{\"pricePerKg\":1}").statusCode()).isEqualTo(403);
            assertThat(kitchenA.delete(CROP_PRICES + "/" + price).statusCode()).isEqualTo(403);
        }

        @Test
        void kitchenCannotReadCreateChangeOrDeleteACustomerPrice() throws Exception {
            String price = idOf(
                    adminBrowser.post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantA, 31, null, "120")));

            assertThat(kitchenA.get(CUSTOMER_PRICES).statusCode()).isEqualTo(403);
            assertThat(kitchenA.get(CUSTOMER_PRICES + "/" + price).statusCode()).isEqualTo(403);
            assertThat(kitchenA.post(CUSTOMER_PRICES, customerPriceJson(spinach, restaurantA, 33, null, "1"))
                            .statusCode())
                    .isEqualTo(403);
            assertThat(kitchenA.put(CUSTOMER_PRICES + "/" + price, "{\"pricePerKg\":1}").statusCode())
                    .isEqualTo(403);
            assertThat(kitchenA.delete(CUSTOMER_PRICES + "/" + price).statusCode()).isEqualTo(403);
            assertThat(dayPrices(week(kitchenA, WEEK_31), spinach)).containsOnly("120.00");
        }
    }

    /** AC4 and US-AU-04: prices in another organisation are never in the order page. */
    @Nested
    class OtherOrganisation {

        @Test
        void pricesFromAnotherOrganisationAreNeverInTheWeek() throws Exception {
            AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN);
            BrowserSession other = loggedIn(otherAdmin);
            String otherCustomer =
                    idOf(other.post("/api/v1/customers", "{\"name\":\"Restaurant C\",\"invoiced\":true}"));
            String otherCategory = idOf(other.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
            String otherCrop = crop(other, otherCategory, "Spinach");
            idOf(other.post(CROP_PRICES, defaultPriceJson(otherCrop, 31, "711.11")));
            idOf(other.post(CUSTOMER_PRICES, customerPriceJson(otherCrop, otherCustomer, 31, null, "733.33")));

            String weekA = kitchenA.get(WEEK_31).body();

            assertThat(weekA).doesNotContain("711.11").doesNotContain("733.33").doesNotContain(otherCrop);
            assertThat(dayPrices(json.readTree(weekA), spinach)).containsOnly("100.00");
        }
    }

    /** The day prices of the crop's row, Monday to Saturday, as text with two decimals, or null. */
    private List<String> dayPrices(JsonNode weekOrRow, String cropId) {
        JsonNode row = weekOrRow.has("crops") ? crop(weekOrRow, cropId) : weekOrRow;
        List<String> prices = new ArrayList<>();
        row.get("prices").forEach(day -> prices.add(
                day.has("pricePerKg") ? day.get("pricePerKg").decimalValue().setScale(2).toPlainString() : null));
        return prices;
    }

    private static JsonNode crop(JsonNode week, String cropId) {
        for (JsonNode row : week.get("crops")) {
            if (row.get("cropId").asString().equals(cropId)) {
                return row;
            }
        }
        throw new AssertionError("No row for " + cropId);
    }

    private JsonNode week(BrowserSession browser, String path) throws Exception {
        HttpResponse<String> response = browser.get(path);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    /** A default price that starts on another day than Monday, which the API cannot create. */
    private void insertDefaultPrice(String cropId, LocalDate from, String pricePerKg) {
        jdbc.sql("""
                        INSERT INTO crop_price (organisation_id, crop_id, valid_from, price_per_kg)
                        VALUES (?, ?, ?, ?)
                        """)
                .params(admin.getOrganisationId(), UUID.fromString(cropId), from, new BigDecimal(pricePerKg))
                .update();
    }

    /** A customer price from another day than Monday, which the API cannot create. */
    private void insertCustomerPrice(String cropId, String customerId, LocalDate from, String pricePerKg) {
        jdbc.sql("""
                        INSERT INTO customer_price (organisation_id, crop_id, customer_id, valid_from, price_per_kg)
                        VALUES (?, ?, ?, ?, ?)
                        """)
                .params(admin.getOrganisationId(), UUID.fromString(cropId), UUID.fromString(customerId), from,
                        new BigDecimal(pricePerKg))
                .update();
    }

    /** Runs a service call with the user logged in, for {@code @PreAuthorize}. */
    private static <T> T as(AppUser user, Supplier<T> call) {
        AuthenticatedUser authenticated = TestUsers.authenticated(user);
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                authenticated, null, authenticated.getAuthorities()));
        try {
            return call.get();
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private static String defaultPriceJson(String cropId, int week, String pricePerKg) {
        return "{\"cropId\":\"" + cropId + "\",\"fromYear\":2030,\"fromWeek\":" + week + ",\"pricePerKg\":"
                + pricePerKg + "}";
    }

    private static String customerPriceJson(
            String cropId, String customerId, int fromWeek, Integer toWeek, String pricePerKg) {
        String to = toWeek == null ? "" : ",\"toYear\":2030,\"toWeek\":" + toWeek;
        return "{\"cropId\":\"" + cropId + "\",\"customerId\":\"" + customerId + "\",\"fromYear\":2030,\"fromWeek\":"
                + fromWeek + to + ",\"pricePerKg\":" + pricePerKg + "}";
    }

    private String planItem(BrowserSession gardener, String plan, String cropId) throws Exception {
        return idOf(gardener.post(
                "/api/v1/harvest-plans/" + plan + "/items",
                "{\"cropId\":\"" + cropId + "\",\"status\":\"IN_SEASON\",\"containerCount\":4,\"containerId\":\""
                        + crate + "\"}"));
    }

    private String crop(BrowserSession browser, String categoryId, String name, String... containerIds)
            throws Exception {
        String containers = containerIds.length == 0 ? "" : "\"" + String.join("\",\"", containerIds) + "\"";
        return idOf(browser.post(
                "/api/v1/crops",
                "{\"name\":\"" + name + "\",\"categoryId\":\"" + categoryId + "\",\"containerIds\":[" + containers
                        + "]}"));
    }

    private AppUser kitchenOf(String customerId, String name) throws Exception {
        AppUser kitchen = colleague(name, Role.KITCHEN);
        HttpResponse<String> linked = adminBrowser.put(
                "/api/v1/users/" + kitchen.getId() + "/customer", "{\"customerId\":\"" + customerId + "\"}");
        assertThat(linked.statusCode()).as(linked.body()).isEqualTo(200);
        return kitchen;
    }

    private AppUser colleague(String name, Role... roles) {
        return testUsers.createIn(admin.getOrganisationId(), name, roles);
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
