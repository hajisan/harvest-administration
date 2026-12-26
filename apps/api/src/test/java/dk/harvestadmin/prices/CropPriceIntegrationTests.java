package dk.harvestadmin.prices;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-PR-01 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 *
 * <p>Weighings do not exist yet (US-VE-01). AC1 and AC4 are tested on {@link CropPriceService#priceOn},
 * the lookup a weighing will use to get its price.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CropPriceIntegrationTests {

    private static final String PRICES = "/api/v1/crop-prices";

    /** Monday of ISO week 20 in 2026. */
    private static final LocalDate WEEK_20 = LocalDate.of(2026, 5, 11);

    /** Monday of ISO week 30 in 2026. */
    private static final LocalDate WEEK_30 = LocalDate.of(2026, 7, 20);

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private CropPriceService prices;

    @Autowired
    private JdbcClient jdbc;

    private AppUser admin;
    private BrowserSession adminBrowser;
    private String spinach;

    @BeforeEach
    void logInAsAdminWithACrop() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        spinach = crop(adminBrowser, "Spinach");
    }

    /** AC1: a price from week 20 is the price for every customer from Monday of week 20. */
    @Nested
    class PriceFromAWeek {

        @Test
        void priceFromWeek20AppliesFromMondayOfWeek20() throws Exception {
            HttpResponse<String> created = adminBrowser.post(PRICES, priceJson(spinach, 2026, 20, "100"));

            assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
            JsonNode price = json.readTree(created.body());
            assertThat(price.get("validFrom").asString()).isEqualTo("2026-05-11");
            assertThat(price.get("fromWeek").asInt()).isEqualTo(20);
            assertThat(price.has("validTo")).isFalse();
            assertThat(price.get("pricePerKg").decimalValue()).isEqualByComparingTo("100");

            assertThat(priceOn(spinach, WEEK_20)).contains(new BigDecimal("100.00"));
            assertThat(priceOn(spinach, LocalDate.of(2026, 12, 31))).contains(new BigDecimal("100.00"));
            assertThat(priceOn(spinach, WEEK_20.minusDays(1))).isEmpty();
        }

        @Test
        void cropWithoutPriceHasNoPrice() {
            assertThat(priceOn(spinach, WEEK_20)).isEmpty();
        }

        @Test
        void week53IsRejectedInAYearWith52Weeks() throws Exception {
            assertThat(adminBrowser.post(PRICES, priceJson(spinach, 2027, 53, "100")).statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser.post(PRICES, priceJson(spinach, 2026, 53, "100")).statusCode())
                    .isEqualTo(201);
        }

        @Test
        void missingOrInvalidPriceIsRejected() throws Exception {
            assertThat(adminBrowser.post(PRICES, priceJson(spinach, 2026, 20, "0")).statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser.post(PRICES, priceJson(spinach, 2026, 20, "-5")).statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser.post(PRICES, priceJson(spinach, 2026, 20, "12.345")).statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser.post(PRICES, priceJson(spinach, 2026, 0, "100")).statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser
                            .post(PRICES, "{\"cropId\":\"" + spinach + "\",\"fromYear\":2026,\"fromWeek\":20}")
                            .statusCode())
                    .isEqualTo(400);
            assertThat(list(adminBrowser)).isEmpty();
        }

        @Test
        void unknownCropIsNotFound() throws Exception {
            assertThat(adminBrowser
                            .post(PRICES, priceJson(UUID.randomUUID().toString(), 2026, 20, "100"))
                            .statusCode())
                    .isEqualTo(404);
        }
    }

    /** AC2: a new price ends the previous one the day before, and the periods do not overlap. */
    @Nested
    class NewPriceEndsThePrevious {

        @Test
        void newPriceFromWeek30EndsThePreviousPriceTheDayBefore() throws Exception {
            String first = create(spinach, 2026, 20, "100");
            create(spinach, 2026, 30, "80");

            JsonNode stored = list(adminBrowser);
            assertThat(stored).hasSize(2);
            JsonNode firstPrice = stored.get(0);
            assertThat(firstPrice.get("id").asString()).isEqualTo(first);
            assertThat(firstPrice.get("validFrom").asString()).isEqualTo("2026-05-11");
            assertThat(firstPrice.get("validTo").asString()).isEqualTo("2026-07-19");
            assertThat(firstPrice.get("toWeek").asInt()).isEqualTo(29);
            JsonNode secondPrice = stored.get(1);
            assertThat(secondPrice.get("validFrom").asString()).isEqualTo("2026-07-20");
            assertThat(secondPrice.has("validTo")).isFalse();
        }

        @Test
        void priceBetweenTwoPricesEndsTheDayBeforeTheNext() throws Exception {
            create(spinach, 2026, 20, "100");
            create(spinach, 2026, 30, "80");

            JsonNode middle = json.readTree(adminBrowser
                    .post(PRICES, priceJson(spinach, 2026, 25, "90"))
                    .body());

            assertThat(middle.get("validFrom").asString()).isEqualTo("2026-06-15");
            assertThat(middle.get("validTo").asString()).isEqualTo("2026-07-19");
            assertThat(list(adminBrowser).get(0).get("validTo").asString()).isEqualTo("2026-06-14");
        }

        @Test
        void priceBeforeTheFirstEndsTheDayBeforeTheFirst() throws Exception {
            create(spinach, 2026, 20, "100");

            JsonNode earlier = json.readTree(adminBrowser
                    .post(PRICES, priceJson(spinach, 2026, 15, "120"))
                    .body());

            assertThat(earlier.get("validTo").asString()).isEqualTo("2026-05-10");
        }

        @Test
        void eachCropHasItsOwnChain() throws Exception {
            String kale = crop(adminBrowser, "Kale");
            create(spinach, 2026, 20, "100");

            create(kale, 2026, 30, "60");

            assertThat(priceOn(spinach, WEEK_30)).contains(new BigDecimal("100.00"));
            assertThat(priceOn(kale, WEEK_30)).contains(new BigDecimal("60.00"));
        }
    }

    /** AC3: overlapping periods are rejected by the database, and the user gets a clear message. */
    @Nested
    class Overlap {

        @Test
        void overlappingPeriodsAreRejectedByTheExclusionConstraint() throws Exception {
            create(spinach, 2026, 20, "100");

            assertThatThrownBy(() -> jdbc.sql("""
                                    INSERT INTO crop_price (organisation_id, crop_id, valid_from, valid_to, price_per_kg)
                                    VALUES (?, ?, ?, ?, 90)
                                    """)
                            .params(admin.getOrganisationId(), UUID.fromString(spinach), WEEK_30, null)
                            .update())
                    .isInstanceOf(DataIntegrityViolationException.class)
                    .hasMessageContaining("crop_price_no_overlap");
        }

        @Test
        void secondPriceFromTheSameWeekAnswers409WithAClearMessage() throws Exception {
            create(spinach, 2026, 20, "100");

            HttpResponse<String> second = adminBrowser.post(PRICES, priceJson(spinach, 2026, 20, "90"));

            assertThat(second.statusCode()).isEqualTo(409);
            assertThat(json.readTree(second.body()).get("detail").asString()).isEqualTo(CropPriceService.OVERLAP);
            assertThat(priceOn(spinach, WEEK_20)).contains(new BigDecimal("100.00"));
            assertThat(list(adminBrowser)).hasSize(1);
        }

        @Test
        void samePeriodForAnotherCropIsAllowed() throws Exception {
            create(spinach, 2026, 20, "100");

            assertThat(adminBrowser
                            .post(PRICES, priceJson(crop(adminBrowser, "Kale"), 2026, 20, "100"))
                            .statusCode())
                    .isEqualTo(201);
        }
    }

    /** AC4: a changed price does not change the price valid on an earlier day. */
    @Nested
    class EarlierDaysKeepTheirPrice {

        @Test
        void dateBeforeAChangeKeepsThePriceValidOnThatDate() throws Exception {
            create(spinach, 2026, 20, "100");
            LocalDate weighedInWeek25 = LocalDate.of(2026, 6, 17);

            create(spinach, 2026, 30, "80");

            assertThat(priceOn(spinach, weighedInWeek25)).contains(new BigDecimal("100.00"));
            assertThat(priceOn(spinach, WEEK_30.minusDays(1))).contains(new BigDecimal("100.00"));
            assertThat(priceOn(spinach, WEEK_30)).contains(new BigDecimal("80.00"));
        }

        @Test
        void correctingAPriceKeepsItsPeriod() throws Exception {
            String first = create(spinach, 2026, 20, "100");
            create(spinach, 2026, 30, "80");

            HttpResponse<String> changed = adminBrowser.put(path(first), "{\"pricePerKg\":95.5}");

            assertThat(changed.statusCode()).isEqualTo(200);
            JsonNode price = json.readTree(changed.body());
            assertThat(price.get("pricePerKg").decimalValue()).isEqualByComparingTo("95.50");
            assertThat(price.get("validTo").asString()).isEqualTo("2026-07-19");
            assertThat(priceOn(spinach, WEEK_30)).contains(new BigDecimal("80.00"));
        }

        @Test
        void deletingAPriceGivesItsPeriodBackToThePriceBefore() throws Exception {
            create(spinach, 2026, 20, "100");
            String second = create(spinach, 2026, 30, "80");

            assertThat(adminBrowser.delete(path(second)).statusCode()).isEqualTo(204);

            JsonNode stored = list(adminBrowser);
            assertThat(stored).hasSize(1);
            assertThat(stored.get(0).has("validTo")).isFalse();
            assertThat(priceOn(spinach, WEEK_30)).contains(new BigDecimal("100.00"));
        }

        @Test
        void deletingAPriceInTheMiddleJoinsItsNeighbours() throws Exception {
            create(spinach, 2026, 20, "100");
            String middle = create(spinach, 2026, 25, "90");
            create(spinach, 2026, 30, "80");

            adminBrowser.delete(path(middle));

            JsonNode stored = list(adminBrowser);
            assertThat(stored.get(0).get("validTo").asString()).isEqualTo("2026-07-19");
            assertThat(stored.get(1).get("validFrom").asString()).isEqualTo("2026-07-20");
        }

        @Test
        void deletingTheFirstPriceLeavesTheDaysBeforeTheNextWithoutAPrice() throws Exception {
            String first = create(spinach, 2026, 20, "100");
            create(spinach, 2026, 30, "80");

            adminBrowser.delete(path(first));

            assertThat(priceOn(spinach, WEEK_20)).isEmpty();
            assertThat(priceOn(spinach, WEEK_30)).contains(new BigDecimal("80.00"));
        }
    }

    /** AC6, AC7 and US-AU-04: only ADMIN creates, changes and deletes prices, every role reads them. */
    @Nested
    class Roles {

        @Test
        void gardenerWithoutAdminCanReadButNotCreateChangeOrDeletePrices() throws Exception {
            BrowserSession gardener = loggedIn(colleague(Role.GARDENER));
            String id = create(spinach, 2026, 20, "100");

            assertCannotCreateChangeOrDelete(gardener, id);
            assertThat(list(gardener)).hasSize(1);
            assertThat(gardener.get(path(id)).statusCode()).isEqualTo(200);
        }

        @Test
        void kitchenCannotCreateChangeOrDeletePrices() throws Exception {
            assertCannotCreateChangeOrDelete(loggedIn(colleague(Role.KITCHEN)), create(spinach, 2026, 20, "100"));
        }

        @Test
        void gardenerWhoIsAlsoAdminCanCreatePrices() throws Exception {
            BrowserSession gardenerAdmin = loggedIn(colleague(Role.GARDENER, Role.ADMIN));

            assertThat(gardenerAdmin.post(PRICES, priceJson(spinach, 2026, 20, "100")).statusCode())
                    .isEqualTo(201);
        }

        @Test
        void gardenerAndAdminCanReadPrices() throws Exception {
            String id = create(spinach, 2026, 20, "100");

            for (Role role : List.of(Role.GARDENER, Role.ADMIN)) {
                BrowserSession browser = loggedIn(colleague(role));
                assertThat(list(browser)).as(role.name()).hasSize(1);
                assertThat(browser.get(path(id)).statusCode()).as(role.name()).isEqualTo(200);
            }
        }

        /** US-AU-04: a kitchen with its own price would see what the other kitchen pays. */
        @Test
        void kitchenCannotReadPrices() throws Exception {
            String id = create(spinach, 2026, 20, "100");
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(kitchen.get(PRICES).statusCode()).isEqualTo(403);
            assertThat(kitchen.get(path(id)).statusCode()).isEqualTo(403);
        }

        @Test
        void userWithTemporaryPasswordCannotReadPrices() throws Exception {
            AppUser newcomer = colleague(Role.GARDENER);
            testUsers.requirePasswordChange(newcomer);

            assertThat(loggedIn(newcomer).get(PRICES).statusCode()).isEqualTo(403);
        }

        @Test
        void anonymousUserCannotReadPrices() throws Exception {
            assertThat(new BrowserSession(port).get(PRICES).statusCode()).isEqualTo(401);
        }

        @Test
        void createWithoutCsrfTokenIsRejected() throws Exception {
            assertThat(adminBrowser
                            .postWithCsrfHeader(PRICES, priceJson(spinach, 2026, 20, "100"), null)
                            .statusCode())
                    .isEqualTo(403);
            assertThat(list(adminBrowser)).isEmpty();
        }

        private void assertCannotCreateChangeOrDelete(BrowserSession browser, String id) throws Exception {
            List<HttpResponse<String>> attempts = List.of(
                    browser.post(PRICES, priceJson(spinach, 2026, 30, "80")),
                    browser.put(path(id), "{\"pricePerKg\":1}"),
                    browser.delete(path(id)));

            assertThat(attempts).allSatisfy(response -> assertThat(response.statusCode())
                    .isEqualTo(403));
            JsonNode stored = list(adminBrowser);
            assertThat(stored).hasSize(1);
            assertThat(stored.get(0).get("pricePerKg").decimalValue()).isEqualByComparingTo("100");
        }
    }

    /** AC7 and US-AU-04: prices in another organisation are never listed and answer 404 by id. */
    @Nested
    class OrganisationScope {

        @Test
        void pricesInAnotherOrganisationAreNotListedAndAnswer404ById() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String othersCrop = crop(otherAdmin, "Chard");
            String othersPrice = json.readTree(otherAdmin
                            .post(PRICES, priceJson(othersCrop, 2026, 20, "70"))
                            .body())
                    .get("id")
                    .asString();
            create(spinach, 2026, 20, "100");

            assertThat(cropIds(list(adminBrowser))).containsExactly(spinach);
            assertThat(adminBrowser.get(path(othersPrice)).statusCode()).isEqualTo(404);
            assertThat(adminBrowser.put(path(othersPrice), "{\"pricePerKg\":1}").statusCode())
                    .isEqualTo(404);
            assertThat(adminBrowser.delete(path(othersPrice)).statusCode()).isEqualTo(404);
            JsonNode theirs = list(otherAdmin);
            assertThat(cropIds(theirs)).containsExactly(othersCrop);
            assertThat(theirs.get(0).get("pricePerKg").decimalValue()).isEqualByComparingTo("70");
        }

        @Test
        void cropInAnotherOrganisationCannotGetAPrice() throws Exception {
            String othersCrop = crop(loggedIn(testUsers.create("Other Admin", Role.ADMIN)), "Chard");

            assertThat(adminBrowser.post(PRICES, priceJson(othersCrop, 2026, 20, "100")).statusCode())
                    .isEqualTo(404);
        }

        @Test
        void unknownPriceIsNotFound() throws Exception {
            String unknown = path(UUID.randomUUID().toString());

            assertThat(adminBrowser.get(unknown).statusCode()).isEqualTo(404);
            assertThat(adminBrowser.put(unknown, "{\"pricePerKg\":1}").statusCode()).isEqualTo(404);
            assertThat(adminBrowser.delete(unknown).statusCode()).isEqualTo(404);
        }
    }

    /** The lookup as weighing will call it, with the admin logged in for {@code @PreAuthorize}. */
    private Optional<BigDecimal> priceOn(String cropId, LocalDate day) {
        AuthenticatedUser user = TestUsers.authenticated(admin);
        SecurityContextHolder.getContext()
                .setAuthentication(UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities()));
        try {
            return prices.priceOn(user, UUID.fromString(cropId), day);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private String create(String cropId, int year, int week, String pricePerKg) throws Exception {
        HttpResponse<String> created = adminBrowser.post(PRICES, priceJson(cropId, year, week, pricePerKg));
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json.readTree(created.body()).get("id").asString();
    }

    /** A crop in the browser's organisation, with a category of its own. */
    private String crop(BrowserSession browser, String name) throws Exception {
        String category = idOf(browser.post("/api/v1/categories", "{\"name\":\"Category for " + name + "\"}"));
        return idOf(browser.post("/api/v1/crops", "{\"name\":\"" + name + "\",\"categoryId\":\"" + category + "\"}"));
    }

    private String idOf(HttpResponse<String> created) throws Exception {
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json.readTree(created.body()).get("id").asString();
    }

    private JsonNode list(BrowserSession browser) throws Exception {
        HttpResponse<String> response = browser.get(PRICES);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private AppUser colleague(Role... roles) {
        return testUsers.createIn(admin.getOrganisationId(), "Test Colleague", roles);
    }

    private BrowserSession loggedIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }

    private static List<String> cropIds(JsonNode list) {
        List<String> ids = new ArrayList<>();
        list.forEach(price -> ids.add(price.get("cropId").asString()));
        return ids;
    }

    private static String path(String id) {
        return PRICES + "/" + id;
    }

    private static String priceJson(String cropId, int year, int week, String pricePerKg) {
        return "{\"cropId\":\"" + cropId + "\",\"fromYear\":" + year + ",\"fromWeek\":" + week + ",\"pricePerKg\":"
                + pricePerKg + "}";
    }
}
