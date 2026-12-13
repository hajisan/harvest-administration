package dk.harvestadmin.weighing;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-VE-01 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 *
 * <p>Today is Monday 29 July 2030 (week 31) in Danish time, so yesterday is in the week before and
 * can have another price.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, WeighingIntegrationTests.FixedClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class WeighingIntegrationTests {

    private static final String WEIGHINGS = "/api/v1/weighings";
    private static final String TODAY = "2030-07-29";
    private static final String YESTERDAY = "2030-07-28";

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

    private AppUser gardener;
    private BrowserSession adminBrowser;
    private BrowserSession gardenerBrowser;
    private String spinach;
    private String restaurantA;
    private String deliTub;

    @BeforeEach
    void logInWithSpinachRestaurantAAndDeliTub() throws Exception {
        AppUser admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardener = testUsers.createIn(admin.getOrganisationId(), "Test Gardener", Role.GARDENER);
        gardenerBrowser = loggedIn(gardener);
        String leaves = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        spinach = idOf(adminBrowser.post(
                "/api/v1/crops", "{\"name\":\"Spinach\",\"categoryId\":\"" + leaves + "\"}"));
        restaurantA = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant A\",\"invoiced\":true}"));
        deliTub = idOf(adminBrowser.post("/api/v1/containers", containerJson("Deli tub", 130)));
    }

    /** AC1 to AC3: the tare of the containers is subtracted, and something must be left. */
    @Nested
    class NetWeight {

        /** AC1. */
        @Test
        void savesNetWeightOfGrossMinusThreeDeliTubs() throws Exception {
            JsonNode saved = register(weighingJson(spinach, restaurantA, deliTub, 3, 1_390, TODAY));

            assertThat(saved.get("netGrams").asInt()).isEqualTo(1_000);
            assertThat(saved.get("grossGrams").asInt()).isEqualTo(1_390);
            assertThat(saved.get("containerId").asString()).isEqualTo(deliTub);
            assertThat(saved.get("containerCount").asInt()).isEqualTo(3);
            assertThat(saved.get("tareGramsEach").asInt()).isEqualTo(130);
            assertThat(saved.get("cropId").asString()).isEqualTo(spinach);
            assertThat(saved.get("customerId").asString()).isEqualTo(restaurantA);
            assertThat(onlyWeighingOn(TODAY).get("id").asString()).isEqualTo(saved.get("id").asString());
        }

        /** AC2. */
        @Test
        void withoutAContainerTheNetWeightIsTheGrossWeight() throws Exception {
            JsonNode saved = register(weighingJson(spinach, restaurantA, null, null, 500, TODAY));

            assertThat(saved.get("netGrams").asInt()).isEqualTo(500);
            assertThat(saved.has("containerId")).isFalse();
            assertThat(saved.get("containerCount").asInt()).isZero();
        }

        /** AC3. */
        @ParameterizedTest
        @ValueSource(ints = {390, 200})
        void netWeightNotAboveZeroIsNotSaved(int grossGrams) throws Exception {
            HttpResponse<String> response =
                    gardenerBrowser.post(WEIGHINGS, weighingJson(spinach, restaurantA, deliTub, 3, grossGrams, TODAY));

            assertThat(response.statusCode()).isEqualTo(400);
            assertThat(json.readTree(response.body()).get("detail").asString())
                    .isEqualTo(Weighing.NET_NOT_ABOVE_ZERO);
            assertThat(weighingsOn(TODAY)).isEmpty();
        }

        @Test
        void containerWithoutANumberIsRejected() throws Exception {
            assertThat(gardenerBrowser
                            .post(WEIGHINGS, weighingJson(spinach, restaurantA, deliTub, null, 1_000, TODAY))
                            .statusCode())
                    .isEqualTo(400);
            assertThat(gardenerBrowser
                            .post(WEIGHINGS, weighingJson(spinach, restaurantA, null, 2, 1_000, TODAY))
                            .statusCode())
                    .isEqualTo(400);
        }
    }

    /** AC4, AC5 and AC11: the price per kg valid on the weighing's day is copied onto it. */
    @Nested
    class Price {

        /** AC4. */
        @Test
        void getsThePriceValidOnTheDayAndAmountOfNetTimesPrice() throws Exception {
            price(spinach, 31, "38.00");

            JsonNode saved = register(weighingJson(spinach, restaurantA, deliTub, 3, 1_390, TODAY));

            assertThat(saved.get("priceStatus").asString()).isEqualTo("PRICED");
            assertThat(saved.get("pricePerKg").decimalValue()).isEqualByComparingTo("38.00");
            assertThat(saved.get("amount").decimalValue()).isEqualByComparingTo("38.00");
        }

        /** AC5. */
        @Test
        void withoutAValidPriceItIsSavedAndMarkedMissingPrice() throws Exception {
            price(spinach, 32, "38.00");

            JsonNode saved = register(weighingJson(spinach, restaurantA, null, null, 500, TODAY));

            assertThat(saved.get("priceStatus").asString()).isEqualTo("MISSING");
            assertThat(saved.has("pricePerKg")).isFalse();
            assertThat(saved.get("amount").decimalValue()).isEqualByComparingTo("0");
            assertThat(onlyWeighingOn(TODAY).get("priceStatus").asString()).isEqualTo("MISSING");
        }

        @Test
        void thePriceIsLookedUpOnTheDayOfTheWeighing() throws Exception {
            price(spinach, 30, "20.00");
            price(spinach, 31, "30.00");

            JsonNode yesterday = register(weighingJson(spinach, restaurantA, null, null, 1_000, YESTERDAY));
            JsonNode today = register(weighingJson(spinach, restaurantA, null, null, 1_000, TODAY));

            assertThat(yesterday.get("pricePerKg").decimalValue()).isEqualByComparingTo("20.00");
            assertThat(today.get("pricePerKg").decimalValue()).isEqualByComparingTo("30.00");
        }

        /** AC11: correcting the price does not change a weighing that has it. */
        @Test
        void keepsItsPriceWhenThePriceIsCorrected() throws Exception {
            String price = price(spinach, 31, "38.00");
            register(weighingJson(spinach, restaurantA, null, null, 1_000, TODAY));

            HttpResponse<String> corrected =
                    adminBrowser.put("/api/v1/crop-prices/" + price, "{\"pricePerKg\":45.00}");

            assertThat(corrected.statusCode()).as(corrected.body()).isEqualTo(200);
            JsonNode kept = onlyWeighingOn(TODAY);
            assertThat(kept.get("pricePerKg").decimalValue()).isEqualByComparingTo("38.00");
            assertThat(kept.get("amount").decimalValue()).isEqualByComparingTo("38.00");
        }

        /** AC11: a new price for the weighing's day does not change a weighing that has a price. */
        @Test
        void keepsItsPriceWhenANewPriceStartsBeforeItsDay() throws Exception {
            price(spinach, 30, "38.00");
            register(weighingJson(spinach, restaurantA, null, null, 1_000, TODAY));

            price(spinach, 31, "45.00");

            assertThat(onlyWeighingOn(TODAY).get("pricePerKg").decimalValue()).isEqualByComparingTo("38.00");
        }
    }

    /** AC6: no harvest plan or order is needed. */
    @Nested
    class DirectRegistration {

        @Test
        void withoutHarvestPlanOrOrderItIsSavedAsADirectRegistration() throws Exception {
            String farmShop =
                    idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Farm shop\",\"invoiced\":false}"));

            JsonNode saved = register(weighingJson(spinach, farmShop, null, null, 2_000, TODAY));

            assertThat(saved.get("customerId").asString()).isEqualTo(farmShop);
            assertThat(saved.has("orderLineId")).isFalse();
            assertThat(onlyWeighingOn(TODAY).get("netGrams").asInt()).isEqualTo(2_000);
        }
    }

    /** AC10: the weighing keeps the tare it was weighed with. */
    @Nested
    class CopiedTare {

        @Test
        void keepsItsTareWhenTheContainerTareIsChanged() throws Exception {
            register(weighingJson(spinach, restaurantA, deliTub, 3, 1_390, TODAY));

            HttpResponse<String> changed = adminBrowser.put("/api/v1/containers/" + deliTub, containerJson("Deli tub", 150));

            assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
            JsonNode kept = onlyWeighingOn(TODAY);
            assertThat(kept.get("tareGramsEach").asInt()).isEqualTo(130);
            assertThat(kept.get("netGrams").asInt()).isEqualTo(1_000);
        }
    }

    /** The day on the device, today or yesterday in Danish time (as decided in #111). */
    @Nested
    class Day {

        @Test
        void withoutADayItIsDatedToday() throws Exception {
            JsonNode saved = register(weighingJson(spinach, restaurantA, null, null, 500, null));

            assertThat(saved.get("weighedOn").asString()).isEqualTo(TODAY);
        }

        @Test
        void yesterdayIsAccepted() throws Exception {
            JsonNode saved = register(weighingJson(spinach, restaurantA, null, null, 500, YESTERDAY));

            assertThat(saved.get("weighedOn").asString()).isEqualTo(YESTERDAY);
            assertThat(onlyWeighingOn(YESTERDAY).get("id").asString()).isEqualTo(saved.get("id").asString());
            assertThat(weighingsOn(TODAY)).isEmpty();
        }

        @ParameterizedTest
        @ValueSource(strings = {"2030-07-27", "2030-07-30"})
        void dayBeforeYesterdayAndTomorrowAreRejected(String day) throws Exception {
            HttpResponse<String> response =
                    gardenerBrowser.post(WEIGHINGS, weighingJson(spinach, restaurantA, null, null, 500, day));

            assertThat(response.statusCode()).isEqualTo(400);
            assertThat(json.readTree(response.body()).get("detail").asString())
                    .isEqualTo(WeighingService.DAY_NOT_ALLOWED);
        }
    }

    @Nested
    class Choices {

        @Test
        void archivedCropOrCustomerIsAConflict() throws Exception {
            adminBrowser.post("/api/v1/crops/" + spinach + "/archive", "");
            assertThat(gardenerBrowser
                            .post(WEIGHINGS, weighingJson(spinach, restaurantA, null, null, 500, TODAY))
                            .statusCode())
                    .isEqualTo(409);

            adminBrowser.post("/api/v1/crops/" + spinach + "/restore", "");
            adminBrowser.post("/api/v1/customers/" + restaurantA + "/archive", "");
            assertThat(gardenerBrowser
                            .post(WEIGHINGS, weighingJson(spinach, restaurantA, null, null, 500, TODAY))
                            .statusCode())
                    .isEqualTo(409);
            assertThat(weighingsOn(TODAY)).isEmpty();
        }
    }

    /** AC8 and AC9: roles and organisation scope (US-AU-04). */
    @Nested
    class Access {

        /** AC8. */
        @Test
        void kitchenCannotRegisterOrListWeighings() throws Exception {
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(kitchen.post(WEIGHINGS, weighingJson(spinach, restaurantA, null, null, 500, TODAY))
                            .statusCode())
                    .isEqualTo(403);
            assertThat(kitchen.get(WEIGHINGS + "?day=" + TODAY).statusCode()).isEqualTo(403);
            assertThat(weighingsOn(TODAY)).isEmpty();
        }

        @Test
        void adminWithoutGardenerCannotRegisterWeighings() throws Exception {
            assertThat(adminBrowser
                            .post(WEIGHINGS, weighingJson(spinach, restaurantA, null, null, 500, TODAY))
                            .statusCode())
                    .isEqualTo(403);
        }

        @Test
        void notLoggedInIsRejected() throws Exception {
            assertThat(new BrowserSession(port).get(WEIGHINGS + "?day=" + TODAY).statusCode())
                    .isEqualTo(401);
        }

        /** AC9: a crop, customer or container in another organisation is not found. */
        @Test
        void cropCustomerOrContainerInAnotherOrganisationIsNotFound() throws Exception {
            Other other = otherOrganisation();

            assertThat(gardenerBrowser
                            .post(WEIGHINGS, weighingJson(other.crop, restaurantA, deliTub, 1, 500, TODAY))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(gardenerBrowser
                            .post(WEIGHINGS, weighingJson(spinach, other.customer, deliTub, 1, 500, TODAY))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(gardenerBrowser
                            .post(WEIGHINGS, weighingJson(spinach, restaurantA, other.container, 1, 500, TODAY))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(weighingsOn(TODAY)).isEmpty();
        }

        /** AC9: weighings in another organisation are never listed. */
        @Test
        void weighingsInAnotherOrganisationAreNeverListed() throws Exception {
            Other other = otherOrganisation();
            other.gardener.post(WEIGHINGS, weighingJson(other.crop, other.customer, other.container, 1, 900, TODAY));
            String own = register(weighingJson(spinach, restaurantA, null, null, 500, TODAY))
                    .get("id")
                    .asString();

            assertThat(onlyWeighingOn(TODAY).get("id").asString()).isEqualTo(own);
            assertThat(other.gardener.get(WEIGHINGS + "?day=" + TODAY).body()).doesNotContain(own);
        }
    }

    /** A second organisation with its own crop, customer, container and gardener. */
    private record Other(BrowserSession gardener, String crop, String customer, String container) {}

    private Other otherOrganisation() throws Exception {
        AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN);
        BrowserSession admin = loggedIn(otherAdmin);
        BrowserSession otherGardener =
                loggedIn(testUsers.createIn(otherAdmin.getOrganisationId(), "Other Gardener", Role.GARDENER));
        String category = idOf(admin.post("/api/v1/categories", "{\"name\":\"Roots\"}"));
        String crop = idOf(admin.post("/api/v1/crops", "{\"name\":\"Carrot\",\"categoryId\":\"" + category + "\"}"));
        String customer = idOf(admin.post("/api/v1/customers", "{\"name\":\"Restaurant B\",\"invoiced\":true}"));
        String container = idOf(admin.post("/api/v1/containers", containerJson("Crate", 900)));
        return new Other(otherGardener, crop, customer, container);
    }

    private JsonNode register(String body) throws Exception {
        HttpResponse<String> response = gardenerBrowser.post(WEIGHINGS, body);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(201);
        return json.readTree(response.body());
    }

    private JsonNode weighingsOn(String day) throws Exception {
        HttpResponse<String> response = gardenerBrowser.get(WEIGHINGS + "?day=" + day);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private JsonNode onlyWeighingOn(String day) throws Exception {
        JsonNode weighings = weighingsOn(day);
        assertThat(weighings).hasSize(1);
        return weighings.get(0);
    }

    /** A price per kg for the crop from Monday of the week in 2030. */
    private String price(String cropId, int week, String pricePerKg) throws Exception {
        return idOf(adminBrowser.post(
                "/api/v1/crop-prices",
                "{\"cropId\":\"" + cropId + "\",\"fromYear\":2030,\"fromWeek\":" + week + ",\"pricePerKg\":"
                        + pricePerKg + "}"));
    }

    private static String weighingJson(
            String cropId, String customerId, String containerId, Integer count, int grossGrams, String day) {
        return "{\"cropId\":\"" + cropId + "\",\"customerId\":\"" + customerId + "\""
                + (containerId == null ? "" : ",\"containerId\":\"" + containerId + "\"")
                + (count == null ? "" : ",\"containerCount\":" + count)
                + ",\"grossGrams\":" + grossGrams
                + (day == null ? "" : ",\"weighedOn\":\"" + day + "\"")
                + "}";
    }

    private static String containerJson(String name, int tareGrams) {
        return "{\"name\":\"" + name + "\",\"icon\":\"TUB\",\"tareGrams\":" + tareGrams + "}";
    }

    private String idOf(HttpResponse<String> created) throws Exception {
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json.readTree(created.body()).get("id").asString();
    }

    private AppUser colleague(Role... roles) {
        return testUsers.createIn(gardener.getOrganisationId(), "Test Colleague", roles);
    }

    private BrowserSession loggedIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }
}
