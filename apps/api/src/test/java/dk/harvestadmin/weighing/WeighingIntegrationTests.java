package dk.harvestadmin.weighing;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.FixedTime;
import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-VE-01 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 *
 * <p>Today is Monday 29 July 2030 (week 31) in Danish time, so yesterday is in the week before and
 * can have another price.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@FixedTime(WeighingIntegrationTests.TODAY + "T08:00:00Z")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class WeighingIntegrationTests {

    private static final String WEIGHINGS = "/api/v1/weighings";
    static final String TODAY = "2030-07-29";
    private static final String YESTERDAY = "2030-07-28";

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

    /**
     * US-OF-01 AC2: the connection drops after the server saved the weighing, so the gardener saves
     * the same entry again with the same key. It is saved once.
     */
    @Nested
    class SavingAgain {

        @Test
        void sameKeyTwiceSavesOneWeighingAndAnswersItAgainWith200() throws Exception {
            UUID key = UUID.randomUUID();
            String body = weighingJson(key, spinach, restaurantA, deliTub, 3, 1_390, TODAY);

            HttpResponse<String> first = gardenerBrowser.post(WEIGHINGS, body);
            HttpResponse<String> again = gardenerBrowser.post(WEIGHINGS, body);

            assertThat(first.statusCode()).as(first.body()).isEqualTo(201);
            assertThat(again.statusCode()).as(again.body()).isEqualTo(200);
            assertThat(json.readTree(again.body())).isEqualTo(json.readTree(first.body()));
            assertThat(onlyWeighingOn(TODAY).get("id").asString())
                    .isEqualTo(json.readTree(first.body()).get("id").asString());
        }

        /** The answer is the weighing as it was saved, so the confirmation shows what was saved. */
        @Test
        void sameKeyWithOtherFiguresAnswersTheSavedWeighing() throws Exception {
            UUID key = UUID.randomUUID();
            register(weighingJson(key, spinach, restaurantA, deliTub, 3, 1_390, TODAY));

            HttpResponse<String> again =
                    gardenerBrowser.post(WEIGHINGS, weighingJson(key, spinach, restaurantA, deliTub, 3, 1_490, TODAY));

            assertThat(again.statusCode()).as(again.body()).isEqualTo(200);
            assertThat(json.readTree(again.body()).get("netGrams").asInt()).isEqualTo(1_000);
            assertThat(onlyWeighingOn(TODAY).get("grossGrams").asInt()).isEqualTo(1_390);
        }

        /** Saving again finds the weighing before anything is checked, e.g. a crop archived since. */
        @Test
        void savingAgainAfterTheCropIsArchivedAnswersTheSavedWeighing() throws Exception {
            UUID key = UUID.randomUUID();
            String body = weighingJson(key, spinach, restaurantA, null, null, 500, TODAY);
            register(body);
            assertThat(adminBrowser.post("/api/v1/crops/" + spinach + "/archive", "{}").statusCode())
                    .isEqualTo(200);

            assertThat(gardenerBrowser.post(WEIGHINGS, body).statusCode()).isEqualTo(200);
            assertThat(weighingsOn(TODAY)).hasSize(1);
        }

        /** Two requests with the same key at once, e.g. one that timed out on the device but still runs. */
        @Test
        void sameKeyAtTheSameTimeSavesOneWeighing() throws Exception {
            String body = weighingJson(UUID.randomUUID(), spinach, restaurantA, null, null, 500, TODAY);
            ExecutorService pool = Executors.newFixedThreadPool(2);
            try {
                List<Future<HttpResponse<String>>> sent = pool.invokeAll(List.of(
                        () -> gardenerBrowser.post(WEIGHINGS, body), () -> gardenerBrowser.post(WEIGHINGS, body)));
                List<Integer> statuses = new ArrayList<>();
                for (Future<HttpResponse<String>> each : sent) {
                    statuses.add(each.get().statusCode());
                }

                assertThat(statuses).containsExactlyInAnyOrder(201, 200);
            } finally {
                pool.shutdown();
            }
            assertThat(weighingsOn(TODAY)).hasSize(1);
        }

        /** The overview counts a weighing saved again once, in grams and in weighings. */
        @Test
        void aWeighingSavedAgainCountsOnceInTheOverview() throws Exception {
            String body = weighingJson(UUID.randomUUID(), spinach, restaurantA, deliTub, 3, 1_390, TODAY);
            register(body);
            assertThat(gardenerBrowser.post(WEIGHINGS, body).statusCode()).isEqualTo(200);

            HttpResponse<String> response =
                    adminBrowser.get("/api/v1/overview/totals?from=" + TODAY + "&to=" + TODAY);

            assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
            JsonNode total = json.readTree(response.body()).get("total");
            assertThat(total.get("weighings").asInt()).isEqualTo(1);
            assertThat(total.get("netGrams").asLong()).isEqualTo(1_000);
        }

        @Test
        void aWeighingWithoutAKeyIsRejected() throws Exception {
            String withoutKey = "{\"cropId\":\"" + spinach + "\",\"customerId\":\"" + restaurantA
                    + "\",\"grossGrams\":500}";

            assertThat(gardenerBrowser.post(WEIGHINGS, withoutKey).statusCode()).isEqualTo(400);
            assertThat(weighingsOn(TODAY)).isEmpty();
        }

        /** US-AU-04: a key never finds a weighing in another organisation. */
        @Test
        void theSameKeyInAnotherOrganisationSavesItsOwnWeighing() throws Exception {
            UUID key = UUID.randomUUID();
            JsonNode own = register(weighingJson(key, spinach, restaurantA, null, null, 500, TODAY));
            Other other = otherOrganisation();

            HttpResponse<String> theirs = other.gardener.post(
                    WEIGHINGS, weighingJson(key, other.crop, other.customer, other.container, 1, 1_900, TODAY));

            assertThat(theirs.statusCode()).as(theirs.body()).isEqualTo(201);
            assertThat(json.readTree(theirs.body()).get("id").asString())
                    .isNotEqualTo(own.get("id").asString());
            assertThat(onlyWeighingOn(TODAY).get("id").asString()).isEqualTo(own.get("id").asString());
        }

        /** US-AU-04: only gardeners register, also with a key that has a weighing. */
        @Test
        void kitchenSendingAKeyThatHasAWeighingIsForbidden() throws Exception {
            UUID key = UUID.randomUUID();
            String body = weighingJson(key, spinach, restaurantA, null, null, 500, TODAY);
            register(body);
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            HttpResponse<String> response = kitchen.post(WEIGHINGS, body);

            assertThat(response.statusCode()).isEqualTo(403);
            assertThat(response.body()).doesNotContain("netGrams");
        }
    }

    /**
     * US-OF-02 AC11: a weighing that waited on the device is dated by when it was made there. Today is
     * Monday 29 July, so Thursday 25 July is past two midnights ago.
     */
    @Nested
    class WaitedOnTheDevice {

        private static final String THURSDAY = "2030-07-25";
        private static final String MADE_ON_THURSDAY = "2030-07-25T09:15:00Z";

        @Test
        void aWeighingThatWaitedPastTwoMidnightsIsSavedOnItsOwnDay() throws Exception {
            price(spinach, 30, "20.00");
            price(spinach, 31, "30.00");

            JsonNode saved = register(waitedJson(UUID.randomUUID(), THURSDAY, MADE_ON_THURSDAY));

            assertThat(saved.get("weighedOn").asString()).isEqualTo(THURSDAY);
            assertThat(saved.get("registeredAt").asString()).isEqualTo(MADE_ON_THURSDAY);
            assertThat(saved.get("createdAt").asString()).isEqualTo(TODAY + "T08:00:00Z");
            assertThat(saved.get("pricePerKg").decimalValue()).isEqualByComparingTo("20.00");
            assertThat(onlyWeighingOn(THURSDAY).get("registeredAt").asString()).isEqualTo(MADE_ON_THURSDAY);
        }

        @Test
        void sentTwiceItIsSavedOnce() throws Exception {
            String body = waitedJson(UUID.randomUUID(), THURSDAY, MADE_ON_THURSDAY);
            register(body);

            assertThat(gardenerBrowser.post(WEIGHINGS, body).statusCode()).isEqualTo(200);
            assertThat(weighingsOn(THURSDAY)).hasSize(1);
        }

        @Test
        void withoutTheTimeOnTheDeviceTheRuleIsStillTodayAndYesterday() throws Exception {
            assertThat(gardenerBrowser
                            .post(WEIGHINGS, weighingJson(spinach, restaurantA, null, null, 500, THURSDAY))
                            .statusCode())
                    .isEqualTo(400);
        }

        @Test
        void aDayThatWasNotTodayOrYesterdayWhenItWasMadeIsRejected() throws Exception {
            for (String day : List.of("2030-07-23", "2030-07-26", TODAY)) {
                assertThat(gardenerBrowser
                                .post(WEIGHINGS, waitedJson(UUID.randomUUID(), day, MADE_ON_THURSDAY))
                                .statusCode())
                        .as(day)
                        .isEqualTo(400);
            }
        }

        /** 422, so the device can tell the gardener that it is too old and not that a figure is wrong. */
        @Test
        void olderThanFourteenDaysIsRejectedWithItsOwnStatus() throws Exception {
            HttpResponse<String> response = gardenerBrowser.post(
                    WEIGHINGS, waitedJson(UUID.randomUUID(), "2030-07-14", "2030-07-14T09:00:00Z"));

            assertThat(response.statusCode()).as(response.body()).isEqualTo(422);
            assertThat(weighingsOn("2030-07-14")).isEmpty();
        }

        /** The day's list is in the order the weighings were made, not the order they arrived. */
        @Test
        void theDaysListIsInTheOrderTheyWereMade() throws Exception {
            register(waitedJson(UUID.randomUUID(), TODAY, TODAY + "T07:30:00Z"));
            register(waitedJson(UUID.randomUUID(), TODAY, TODAY + "T06:30:00Z"));

            JsonNode listed = weighingsOn(TODAY);

            assertThat(listed.get(0).get("registeredAt").asString()).isEqualTo(TODAY + "T07:30:00Z");
            assertThat(listed.get(1).get("registeredAt").asString()).isEqualTo(TODAY + "T06:30:00Z");
        }

        /** The history is an audit trail, so its times are the server's and never the device's. */
        @Test
        void itsHistoryStartsWhenTheServerSavedIt() throws Exception {
            String id = register(waitedJson(UUID.randomUUID(), THURSDAY, MADE_ON_THURSDAY))
                    .get("id")
                    .asString();

            JsonNode history =
                    json.readTree(adminBrowser.get(WEIGHINGS + "/" + id + "/history").body());

            assertThat(history.get(0).get("kind").asString()).isEqualTo("REGISTER");
            assertThat(history.get(0).get("at").asString()).isEqualTo(TODAY + "T08:00:00Z");
        }

        /** US-AU-04. */
        @Test
        void kitchenIsForbiddenAndACropInAnotherOrganisationIsNotFound() throws Exception {
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));
            assertThat(kitchen.post(WEIGHINGS, waitedJson(UUID.randomUUID(), THURSDAY, MADE_ON_THURSDAY))
                            .statusCode())
                    .isEqualTo(403);

            Other other = otherOrganisation();
            assertThat(other.gardener
                            .post(WEIGHINGS, waitedJson(UUID.randomUUID(), THURSDAY, MADE_ON_THURSDAY))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(weighingsOn(THURSDAY)).isEmpty();
        }

        private String waitedJson(UUID key, String day, String registeredAt) {
            String body = weighingJson(key, spinach, restaurantA, null, null, 500, day);
            return body.substring(0, body.length() - 1) + ",\"registeredAt\":\"" + registeredAt + "\"}";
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
        return weighingJson(UUID.randomUUID(), cropId, customerId, containerId, count, grossGrams, day);
    }

    private static String weighingJson(
            UUID key, String cropId, String customerId, String containerId, Integer count, int grossGrams, String day) {
        return "{\"idempotencyKey\":\"" + key + "\",\"cropId\":\"" + cropId + "\",\"customerId\":\""
                + customerId + "\""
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
