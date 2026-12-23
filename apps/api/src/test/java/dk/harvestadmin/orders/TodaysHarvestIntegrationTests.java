package dk.harvestadmin.orders;

import static dk.harvestadmin.OverlappingChanges.signedIn;
import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.FixedTime;
import dk.harvestadmin.OverlappingChanges;
import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import dk.harvestadmin.weighing.WeighingService;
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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-DH-01 and weighing today's harvest (US-VE-04) against the running application and a real
 * PostgreSQL database, over HTTP with cookies and CSRF tokens as from the web app. Roles and
 * organisation scope follow US-AU-04.
 *
 * <p>Today is Wednesday 31 July 2030 in Danish time. Week 31 has a plan with "Spinach" in "Crate"
 * and "Half crate", and two kitchens order from it.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@FixedTime(TodaysHarvestIntegrationTests.WEDNESDAY + "T08:00:00Z")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class TodaysHarvestIntegrationTests {

    private static final String TUESDAY = "2030-07-30";
    static final String WEDNESDAY = "2030-07-31";
    private static final String THURSDAY = "2030-08-01";
    private static final String MONDAY = "2030-07-29";

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private TransactionTemplate transaction;

    @Autowired
    private TodaysHarvestService todaysHarvest;

    @Autowired
    private WeighingService weighingService;

    private AppUser admin;
    private AppUser gardener;
    private BrowserSession adminBrowser;
    private BrowserSession gardenerBrowser;
    private BrowserSession kitchenA;
    private BrowserSession kitchenB;
    private String restaurantA;
    private String restaurantB;
    private String crate;
    private String halfCrate;
    private String spinach;
    private String plan;
    private String spinachItem;

    @BeforeEach
    void planWeek31WithSpinachAndLinkTwoKitchens() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardener = colleague("Test Gardener", Role.GARDENER);
        gardenerBrowser = loggedIn(gardener);
        restaurantA = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant A\",\"invoiced\":true}"));
        restaurantB = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant B\",\"invoiced\":true}"));
        kitchenA = loggedIn(kitchenOf(restaurantA, "Kitchen A"));
        kitchenB = loggedIn(kitchenOf(restaurantB, "Kitchen B"));

        crate = idOf(adminBrowser.post(
                "/api/v1/containers", "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":900}"));
        halfCrate = idOf(adminBrowser.post(
                "/api/v1/containers", "{\"name\":\"Half crate\",\"icon\":\"LOW_CRATE\",\"tareGrams\":500}"));
        String leaves = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        spinach = idOf(adminBrowser.post(
                "/api/v1/crops",
                "{\"name\":\"Spinach\",\"categoryId\":\"" + leaves + "\",\"containerIds\":[\"" + crate + "\",\""
                        + halfCrate + "\"]}"));

        plan = idOf(gardenerBrowser.post("/api/v1/harvest-plans", "{\"isoYear\":2030,\"isoWeek\":31}"));
        spinachItem = idOf(gardenerBrowser.post(
                "/api/v1/harvest-plans/" + plan + "/items",
                "{\"cropId\":\"" + spinach + "\",\"status\":\"IN_SEASON\",\"containerCount\":6,\"containerId\":\""
                        + crate + "\"}"));
    }

    /** AC1: the day's orders, which the page groups by customer. */
    @Nested
    class Reading {

        /** AC1. */
        @Test
        void gardenerSeesTodaysOrderLinesWithCustomerCropQuantityAndNote() throws Exception {
            order(kitchenA, WEDNESDAY, 2, crate, "Small leaves only");
            order(kitchenB, WEDNESDAY, 1, halfCrate, null);
            order(kitchenA, THURSDAY, 1, crate, null);

            JsonNode day = harvest(WEDNESDAY);

            assertThat(day.get("day").asString()).isEqualTo(WEDNESDAY);
            assertThat(customersOf(day.get("lines"))).containsExactly(restaurantA, restaurantB);
            JsonNode first = day.get("lines").get(0);
            assertThat(first.get("cropId").asString()).isEqualTo(spinach);
            assertThat(first.get("deliveryDate").asString()).isEqualTo(WEDNESDAY);
            assertThat(first.get("containerCount").asInt()).isEqualTo(2);
            assertThat(first.get("containerId").asString()).isEqualTo(crate);
            assertThat(first.get("note").asString()).isEqualTo("Small leaves only");
            assertThat(first.get("planStatus").asString()).isEqualTo("IN_SEASON");
            assertThat(first.get("harvested").asBoolean()).isFalse();
            assertThat(first.has("harvestedAt")).isFalse();
            assertThat(day.get("lines").get(1).get("containerId").asString()).isEqualTo(halfCrate);
        }

        /** A line the kitchen has cancelled is not on today's harvest. */
        @Test
        void aCancelledLineIsLeftOut() throws Exception {
            order(kitchenA, WEDNESDAY, 2, crate, null);
            assertThat(kitchenA.put(cell(WEDNESDAY), "{\"lines\":[]}").statusCode()).isEqualTo(200);

            assertThat(harvest(WEDNESDAY).get("lines")).isEmpty();
        }

        /** "Sidste gang i sæsonen" on the design board. */
        @Test
        void theCropsStatusOnThePlanIsShown() throws Exception {
            order(kitchenA, WEDNESDAY, 1, crate, null);
            assertThat(gardenerBrowser.patch(
                                    "/api/v1/harvest-plans/" + plan + "/items/" + spinachItem,
                                    "{\"status\":\"LAST_TIME\",\"containerCount\":6,\"containerId\":\"" + crate + "\"}")
                            .statusCode())
                    .isEqualTo(200);

            assertThat(harvest(WEDNESDAY).get("lines").get(0).get("planStatus").asString()).isEqualTo("LAST_TIME");
        }

        /**
         * A crop with orders cannot be removed from the plan (US-BE-01), so a line on today's
         * harvest never loses its plan item and is never hidden.
         */
        @Test
        void aCropWithOrdersTodayCannotBeRemovedAndItsLineStaysOnTodaysHarvest() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);

            HttpResponse<String> removed =
                    gardenerBrowser.delete("/api/v1/harvest-plans/" + plan + "/items/" + spinachItem);

            assertThat(removed.statusCode()).isEqualTo(409);
            JsonNode lines = harvest(WEDNESDAY).get("lines");
            assertThat(lines).hasSize(1);
            assertThat(lines.get(0).get("id").asString()).isEqualTo(line);
            assertThat(lines.get(0).get("cropId").asString()).isEqualTo(spinach);
        }

        /** The page without orders says when the next order is. */
        @Test
        void aDayWithoutOrdersNamesTheNextDayWithOrders() throws Exception {
            order(kitchenA, THURSDAY, 1, crate, null);

            JsonNode wednesday = harvest(WEDNESDAY);
            JsonNode thursday = harvest(THURSDAY);

            assertThat(wednesday.get("lines")).isEmpty();
            assertThat(wednesday.get("nextDayWithLines").asString()).isEqualTo(THURSDAY);
            assertThat(thursday.get("lines")).hasSize(1);
            assertThat(thursday.has("nextDayWithLines")).isFalse();
        }
    }

    /** AC2 and AC3: marking harvested and undoing it. */
    @Nested
    class Marking {

        /** AC2. */
        @Test
        void markingALineHarvestedStoresWhenAndByWhom() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 2, crate, null);

            JsonNode marked = mark(line, true);

            assertThat(marked.get("harvested").asBoolean()).isTrue();
            assertThat(marked.get("harvestedAt").asString()).isEqualTo(WEDNESDAY + "T08:00:00Z");
            assertThat(harvest(WEDNESDAY).get("lines").get(0).get("harvested").asBoolean()).isTrue();
            assertThat(jdbc.sql("SELECT harvested_by FROM order_line WHERE id = ?")
                            .param(UUID.fromString(line))
                            .query(UUID.class)
                            .single())
                    .isEqualTo(gardener.getId());
        }

        /** AC3. */
        @Test
        void markingAgainAsNotHarvestedClearsTheMark() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 2, crate, null);
            mark(line, true);

            JsonNode undone = mark(line, false);

            assertThat(undone.get("harvested").asBoolean()).isFalse();
            assertThat(undone.has("harvestedAt")).isFalse();
            assertThat(harvest(WEDNESDAY).get("lines").get(0).get("harvested").asBoolean()).isFalse();
        }

        /** Decided on the story: a mark made before midnight may reach the server after it. */
        @Test
        void aLineForYesterdayCanBeMarked() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);
            moveTo(line, TUESDAY);

            assertThat(mark(line, true).get("harvested").asBoolean()).isTrue();
        }

        /** Decided on the story: only today and yesterday, checked on the server. */
        @Test
        void aLineForTomorrowOrEarlierThanYesterdayIsRejected() throws Exception {
            String tomorrow = order(kitchenA, THURSDAY, 1, crate, null);
            String earlier = order(kitchenB, WEDNESDAY, 1, crate, null);
            moveTo(earlier, MONDAY);

            assertThat(markResponse(tomorrow, true).statusCode()).isEqualTo(409);
            assertThat(markResponse(earlier, true).statusCode()).isEqualTo(409);
            assertThat(harvest(THURSDAY).get("lines").get(0).get("harvested").asBoolean()).isFalse();
        }

        @Test
        void aCancelledLineIsNotFound() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);
            assertThat(kitchenA.put(cell(WEDNESDAY), "{\"lines\":[]}").statusCode()).isEqualTo(200);

            assertThat(markResponse(line, true).statusCode()).isEqualTo(404);
        }

        @Test
        void aMarkWithoutTheFieldIsRejected() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);

            assertThat(gardenerBrowser.put(harvested(line), "{}").statusCode()).isEqualTo(400);
        }
    }

    /** AC4: the mark stores no quantity, and what is weighed is what is invoiced. */
    @Nested
    class Invoicing {

        /** AC4. */
        @Test
        void harvestedMarkKeepsTheOrderedQuantityAndTheWeighingIsWhatIsInvoiced() throws Exception {
            idOf(adminBrowser.post(
                    "/api/v1/crop-prices",
                    "{\"cropId\":\"" + spinach + "\",\"fromYear\":2030,\"fromWeek\":31,\"pricePerKg\":40.00}"));
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            idOf(gardenerBrowser.post(
                    "/api/v1/weighings",
                    "{\"idempotencyKey\":\"" + UUID.randomUUID() + "\",\"cropId\":\"" + spinach + "\",\"customerId\":\"" + restaurantA
                            + "\",\"grossGrams\":2500,\"weighedOn\":\"" + WEDNESDAY + "\"}"));

            JsonNode harvestedLine = harvest(WEDNESDAY).get("lines").get(0);
            JsonNode kitchensWeek = json.readTree(kitchenA.get("/api/v1/orders/weeks/2030/31").body());

            assertThat(harvestedLine.get("containerCount").asInt()).isEqualTo(3);
            assertThat(harvestedLine.get("containerId").asString()).isEqualTo(crate);
            assertThat(kitchensWeek.get("deliveredSoFar").decimalValue()).isEqualByComparingTo("100.00");
        }
    }

    /** US-VE-04: weighing the harvested lines. */
    @Nested
    class Weighing {

        /** AC1. */
        @Test
        void harvestedLinesAreListedToWeighWithCustomerCropAndOrderedQuantity() throws Exception {
            String harvested = order(kitchenA, WEDNESDAY, 3, crate, "Small leaves only");
            order(kitchenB, WEDNESDAY, 1, halfCrate, null);
            mark(harvested, true);

            JsonNode lines = toWeigh(WEDNESDAY);

            assertThat(lines).hasSize(1);
            JsonNode line = lines.get(0);
            assertThat(line.get("id").asString()).isEqualTo(harvested);
            assertThat(line.get("customerId").asString()).isEqualTo(restaurantA);
            assertThat(line.get("cropId").asString()).isEqualTo(spinach);
            assertThat(line.get("containerCount").asInt()).isEqualTo(3);
            assertThat(line.get("containerId").asString()).isEqualTo(crate);
            assertThat(line.get("note").asString()).isEqualTo("Small leaves only");
            assertThat(line.get("state").asString()).isEqualTo("NOT_WEIGHED");
            assertThat(line.get("weighed").get("numerator").asLong()).isZero();
            assertThat(line.get("closed").asBoolean()).isFalse();
            assertThat(line.get("weighings")).isEmpty();
        }

        /** AC1: the gardener does not choose crop and customer. */
        @Test
        void aWeighingOnALineGetsTheLinesCropCustomerAndDay() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);

            JsonNode weighed = weigh(line, 2, crate, 4_000);

            JsonNode weighing = weighed.get("weighing");
            assertThat(weighing.get("cropId").asString()).isEqualTo(spinach);
            assertThat(weighing.get("customerId").asString()).isEqualTo(restaurantA);
            assertThat(weighing.get("weighedOn").asString()).isEqualTo(WEDNESDAY);
            assertThat(weighing.get("netGrams").asInt()).isEqualTo(2_200);
            assertThat(jdbc.sql("SELECT order_line_id FROM weighing WHERE id = ?")
                            .param(UUID.fromString(weighing.get("id").asString()))
                            .query(UUID.class)
                            .single())
                    .isEqualTo(UUID.fromString(line));
            JsonNode todays = json.readTree(gardenerBrowser.get("/api/v1/weighings?day=" + WEDNESDAY).body());
            assertThat(todays).hasSize(1);
        }

        /** AC2. */
        @Test
        void weighingTwoOfThreeCratesKeepsTheLineOnTheListAsPartlyWeighed() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);

            JsonNode weighed = weigh(line, 2, crate, 4_000);

            assertThat(weighed.get("line").get("state").asString()).isEqualTo("PARTLY_WEIGHED");
            JsonNode listed = toWeigh(WEDNESDAY).get(0);
            assertThat(listed.get("state").asString()).isEqualTo("PARTLY_WEIGHED");
            assertThat(listed.get("weighed").get("numerator").asLong()).isEqualTo(2);
            assertThat(listed.get("weighed").get("denominator").asLong()).isEqualTo(1);
            assertThat(listed.get("weighings")).hasSize(1);
            assertThat(listed.get("weighings").get(0).get("containerCount").asInt()).isEqualTo(2);
            assertThat(listed.get("weighings").get(0).get("netGrams").asInt()).isEqualTo(2_200);
        }

        /** AC2 with ContainerConversion (D9): the last crate weighed as two half crates. */
        @Test
        void theLastCrateWeighedAsTwoHalfCratesWeighsTheLineAndItLeavesTheList() throws Exception {
            HttpResponse<String> changed = adminBrowser.put(
                    "/api/v1/containers/" + halfCrate,
                    "{\"name\":\"Half crate\",\"icon\":\"LOW_CRATE\",\"tareGrams\":500,\"countsAs\":{\"containerId\":\""
                            + crate + "\",\"numerator\":1,\"denominator\":2}}");
            assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            weigh(line, 2, crate, 4_000);

            JsonNode weighed = weigh(line, 2, halfCrate, 2_000);

            assertThat(weighed.get("line").get("state").asString()).isEqualTo("WEIGHED");
            assertThat(toWeigh(WEDNESDAY)).isEmpty();
        }

        @Test
        void aLineThatIsNotHarvestedCannotBeWeighed() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);

            assertThat(weighResponse(line, 1, crate, 2_000).statusCode()).isEqualTo(409);
            assertThat(weighingsInDatabase()).isZero();
        }

        @Test
        void aCancelledLineCannotBeWeighed() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);
            mark(line, true);
            assertThat(kitchenA.put(cell(WEDNESDAY), "{\"lines\":[]}").statusCode()).isEqualTo(200);

            assertThat(weighResponse(line, 1, crate, 2_000).statusCode()).isEqualTo(404);
            assertThat(toWeigh(WEDNESDAY)).isEmpty();
        }

        @Test
        void aLineForEarlierThanYesterdayCannotBeWeighed() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);
            mark(line, true);
            moveTo(line, MONDAY);

            assertThat(weighResponse(line, 1, crate, 2_000).statusCode()).isEqualTo(409);
        }

        @Test
        void aNetWeightNotAboveZeroIsRejected() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);
            mark(line, true);

            assertThat(weighResponse(line, 1, crate, 900).statusCode()).isEqualTo(400);
            assertThat(weighingsInDatabase()).isZero();
        }

        /** Decided on the story, carried over from US-DH-01. */
        @Test
        void aLineWithWeighingsCannotBeMarkedNotHarvested() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            weigh(line, 1, crate, 2_000);

            assertThat(markResponse(line, false).statusCode()).isEqualTo(409);
            assertThat(harvest(WEDNESDAY).get("lines").get(0).get("harvested").asBoolean()).isTrue();
        }
    }

    /** US-VE-02 on a line: correcting or deleting a weighing changes how much of the line is weighed. */
    @Nested
    class CorrectingAWeighingOnALine {

        @Test
        void deletingAWeighingLowersHowMuchOfTheLineIsWeighedAndUndoRaisesItAgain() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            weigh(line, 1, crate, 2_000);
            String second = weighingIdOf(weigh(line, 1, crate, 2_000));

            assertThat(gardenerBrowser.delete(weighing(second)).statusCode()).isEqualTo(204);

            JsonNode listed = toWeigh(WEDNESDAY).get(0);
            assertThat(listed.get("weighed").get("numerator").asLong()).isEqualTo(1);
            assertThat(listed.get("weighings")).hasSize(1);
            assertThat(gardenerBrowser.post(weighing(second) + "/restore", "").statusCode()).isEqualTo(200);
            assertThat(toWeigh(WEDNESDAY).get(0).get("weighed").get("numerator").asLong()).isEqualTo(2);
        }

        @Test
        void deletingAWeighingOfAWeighedLinePutsItBackOnTheList() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 2, crate, null);
            mark(line, true);
            weigh(line, 1, crate, 2_000);
            String last = weighingIdOf(weigh(line, 1, crate, 2_000));
            assertThat(toWeigh(WEDNESDAY)).isEmpty();

            assertThat(gardenerBrowser.delete(weighing(last)).statusCode()).isEqualTo(204);

            assertThat(toWeigh(WEDNESDAY).get(0).get("state").asString()).isEqualTo("PARTLY_WEIGHED");
        }

        @Test
        void correctingTheNumberOfContainersChangesHowMuchIsWeighed() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            String weighed = weighingIdOf(weigh(line, 1, crate, 2_000));

            HttpResponse<String> corrected = gardenerBrowser.put(weighing(weighed), correction(spinach, restaurantA, 2));

            assertThat(corrected.statusCode()).as(corrected.body()).isEqualTo(200);
            assertThat(toWeigh(WEDNESDAY).get(0).get("weighed").get("numerator").asLong()).isEqualTo(2);
        }

        @Test
        void theCropOrCustomerOfAWeighingOnALineCannotBeChanged() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            JsonNode made = weigh(line, 1, crate, 2_000);
            assertThat(made.get("weighing").get("cropAndCustomerFixed").asBoolean()).isTrue();
            String weighed = weighingIdOf(made);

            assertThat(gardenerBrowser
                            .put(weighing(weighed), correction(spinach, restaurantB, 1))
                            .statusCode())
                    .isEqualTo(409);
        }

        @Test
        void afterTheLastWeighingIsDeletedTheLineCanBeMarkedNotHarvested() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            String only = weighingIdOf(weigh(line, 1, crate, 2_000));

            assertThat(gardenerBrowser.delete(weighing(only)).statusCode()).isEqualTo(204);

            assertThat(toWeigh(WEDNESDAY).get(0).get("state").asString()).isEqualTo("NOT_WEIGHED");
            assertThat(mark(line, false).get("harvested").asBoolean()).isFalse();
        }

        @Test
        void deletingTheLastWeighingOfAClosedLineReopensItSoItCanBeWeighedAgain() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            String only = weighingIdOf(weigh(line, 1, crate, 2_000));
            close(line, true);

            assertThat(gardenerBrowser.delete(weighing(only)).statusCode()).isEqualTo(204);

            assertThat(toWeigh(WEDNESDAY).get(0).get("closed").asBoolean()).isFalse();
            assertThat(weighResponse(line, 1, crate, 2_000).statusCode()).isEqualTo(201);
        }

        @Test
        void deletingOneOfTwoWeighingsKeepsTheLineClosed() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            weigh(line, 1, crate, 2_000);
            String second = weighingIdOf(weigh(line, 1, crate, 2_000));
            close(line, true);

            assertThat(gardenerBrowser.delete(weighing(second)).statusCode()).isEqualTo(204);

            assertThat(toWeigh(WEDNESDAY)).isEmpty();
        }

        @Test
        void undoOnALineThatIsNoLongerHarvestedIsAConflict() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            String only = weighingIdOf(weigh(line, 1, crate, 2_000));
            assertThat(gardenerBrowser.delete(weighing(only)).statusCode()).isEqualTo(204);
            mark(line, false);

            assertThat(gardenerBrowser.post(weighing(only) + "/restore", "").statusCode()).isEqualTo(409);
            assertThat(weighingDeleted(only)).isTrue();
        }

        @Test
        void undoOnACancelledLineIsAConflict() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            String only = weighingIdOf(weigh(line, 1, crate, 2_000));
            assertThat(gardenerBrowser.delete(weighing(only)).statusCode()).isEqualTo(204);
            mark(line, false);
            assertThat(kitchenA.put(cell(WEDNESDAY), "{\"lines\":[]}").statusCode()).isEqualTo(200);

            assertThat(gardenerBrowser.post(weighing(only) + "/restore", "").statusCode()).isEqualTo(409);
        }

        private String correction(String cropId, String customerId, int count) {
            return "{\"cropId\":\"" + cropId + "\",\"customerId\":\"" + customerId + "\",\"containerId\":\"" + crate
                    + "\",\"containerCount\":" + count + ",\"grossGrams\":4000}";
        }

        private static String weighing(String id) {
            return "/api/v1/weighings/" + id;
        }

        private boolean weighingDeleted(String id) {
            return jdbc.sql("SELECT deleted_at IS NOT NULL FROM weighing WHERE id = ?")
                    .param(UUID.fromString(id))
                    .query(Boolean.class)
                    .single();
        }

        private static String weighingIdOf(JsonNode weighed) {
            return weighed.get("weighing").get("id").asString();
        }
    }

    /**
     * #166: deleting a weighing locks the weighing and then its line, and weighing on the line locks
     * the line. Whichever comes first, the other waits and then succeeds: they never lock each
     * other out.
     */
    @Nested
    class DeletingWhileTheLineIsWeighed {

        @Test
        void weighingOnALineWaitsForTheDeletionThatReopensIt() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            String only = weigh(line, 1, crate, 2_000).get("weighing").get("id").asString();
            close(line, true);

            HttpResponse<String> weighed = new OverlappingChanges(transaction, jdbc).whileOpen(
                    () -> weighingService.delete(signedIn(gardener), UUID.fromString(only)),
                    () -> weighResponse(line, 1, crate, 2_100));

            assertThat(weighed.statusCode()).as(weighed.body()).isEqualTo(201);
            JsonNode left = json.readTree(weighed.body()).get("line");
            assertThat(left.get("weighings")).hasSize(1);
        }

        @Test
        void deletingTheLastWeighingWaitsForAWeighingOnTheLine() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            String first = weigh(line, 1, crate, 2_000).get("weighing").get("id").asString();

            HttpResponse<String> deleted = new OverlappingChanges(transaction, jdbc).whileOpen(
                    () -> todaysHarvest.weigh(
                            signedIn(gardener),
                            UUID.fromString(line),
                            UUID.randomUUID(),
                            UUID.fromString(crate),
                            1,
                            2_100,
                            null),
                    () -> gardenerBrowser.delete("/api/v1/weighings/" + first));

            assertThat(deleted.statusCode()).as(deleted.body()).isEqualTo(204);
            assertThat(toWeigh(WEDNESDAY).get(0).get("weighings")).hasSize(1);
        }
    }

    /** US-VE-04, decided on the story: closing a partly weighed line, and undoing it. */
    @Nested
    class Closing {

        @Test
        void closingAPartlyWeighedLineTakesItOffTheListAndReopeningPutsItBack() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            weigh(line, 2, crate, 4_000);

            JsonNode closed = close(line, true);
            assertThat(closed.get("state").asString()).isEqualTo("WEIGHED");
            assertThat(closed.get("closed").asBoolean()).isTrue();
            assertThat(toWeigh(WEDNESDAY)).isEmpty();
            assertThat(jdbc.sql("SELECT closed_by FROM order_line WHERE id = ?")
                            .param(UUID.fromString(line))
                            .query(UUID.class)
                            .single())
                    .isEqualTo(gardener.getId());

            JsonNode reopened = close(line, false);
            assertThat(reopened.get("state").asString()).isEqualTo("PARTLY_WEIGHED");
            assertThat(toWeigh(WEDNESDAY)).hasSize(1);
        }

        @Test
        void aLineWithoutWeighingsCannotBeClosed() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);

            assertThat(closeResponse(line, true).statusCode()).isEqualTo(409);
            assertThat(toWeigh(WEDNESDAY).get(0).get("closed").asBoolean()).isFalse();
        }

        @Test
        void aClosedLineCannotBeWeighedUntilItIsReopened() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            weigh(line, 2, crate, 4_000);
            close(line, true);

            assertThat(weighResponse(line, 1, crate, 2_000).statusCode()).isEqualTo(409);
            close(line, false);
            assertThat(weighResponse(line, 1, crate, 2_000).statusCode()).isEqualTo(201);
        }

        @Test
        void closingWithoutTheFieldIsRejected() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);

            assertThat(gardenerBrowser.put(closed(line), "{}").statusCode()).isEqualTo(400);
        }
    }

    /**
     * US-OF-01 AC2: the connection drops after the server saved the weighing on the line, so the
     * gardener saves the same entry again with the same key. It is saved once.
     */
    @Nested
    class SavingAgain {

        @Test
        void sameKeyTwiceOnALineSavesOneWeighingAndAnswersItAgainWith200() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            String body = weighingBody(UUID.randomUUID(), 1, crate, 2_000);

            HttpResponse<String> first = gardenerBrowser.post(weighings(line), body);
            HttpResponse<String> again = gardenerBrowser.post(weighings(line), body);

            assertThat(first.statusCode()).as(first.body()).isEqualTo(201);
            assertThat(again.statusCode()).as(again.body()).isEqualTo(200);
            JsonNode answered = json.readTree(again.body());
            assertThat(answered.get("weighing")).isEqualTo(json.readTree(first.body()).get("weighing"));
            assertThat(answered.get("line").get("weighings")).hasSize(1);
            assertThat(weighingsInDatabase()).isEqualTo(1);
            assertThat(toWeigh(WEDNESDAY).get(0).get("weighed").get("numerator").asLong()).isEqualTo(1);
        }

        /** The line was closed after the lost answer: saving again still finds the weighing. */
        @Test
        void savingAgainAfterTheLineIsClosedAnswersTheSavedWeighing() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            String body = weighingBody(UUID.randomUUID(), 1, crate, 2_000);
            assertThat(gardenerBrowser.post(weighings(line), body).statusCode()).isEqualTo(201);
            close(line, true);

            HttpResponse<String> again = gardenerBrowser.post(weighings(line), body);

            assertThat(again.statusCode()).as(again.body()).isEqualTo(200);
            assertThat(json.readTree(again.body()).get("line").get("closed").asBoolean()).isTrue();
            assertThat(weighingsInDatabase()).isEqualTo(1);
        }

        @Test
        void aKeyUsedOnAnotherLineOrWithoutALineIsAConflict() throws Exception {
            String first = order(kitchenA, WEDNESDAY, 3, crate, null);
            String second = order(kitchenB, WEDNESDAY, 3, crate, null);
            mark(first, true);
            mark(second, true);
            UUID key = UUID.randomUUID();
            assertThat(gardenerBrowser
                            .post(weighings(first), weighingBody(key, 1, crate, 2_000))
                            .statusCode())
                    .isEqualTo(201);

            assertThat(gardenerBrowser
                            .post(weighings(second), weighingBody(key, 1, crate, 2_000))
                            .statusCode())
                    .isEqualTo(409);
            assertThat(gardenerBrowser
                            .post(
                                    "/api/v1/weighings",
                                    "{\"idempotencyKey\":\"" + key + "\",\"cropId\":\"" + spinach
                                            + "\",\"customerId\":\"" + restaurantA + "\",\"grossGrams\":500}")
                            .statusCode())
                    .isEqualTo(409);
            assertThat(weighingsInDatabase()).isEqualTo(1);
        }

        /** US-AU-04: the kitchen cannot weigh, also with a key that has a weighing. */
        @Test
        void kitchenSendingAKeyThatHasAWeighingIsForbidden() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            String body = weighingBody(UUID.randomUUID(), 1, crate, 2_000);
            assertThat(gardenerBrowser.post(weighings(line), body).statusCode()).isEqualTo(201);

            HttpResponse<String> response = kitchenA.post(weighings(line), body);

            assertThat(response.statusCode()).isEqualTo(403);
            assertThat(response.body()).doesNotContain("netGrams");
        }
    }

    /**
     * US-OF-02 AC11: a weighing on a line that waited on the device counts its days from when it was
     * made there. Today is Wednesday, so Monday's line is past two midnights ago.
     */
    @Nested
    class WaitedOnTheDevice {

        @Test
        void aWeighingThatWaitedPastTwoMidnightsIsSavedOnTheLinesDay() throws Exception {
            String line = harvestedLineOn(MONDAY);

            HttpResponse<String> response = gardenerBrowser.post(weighings(line), waitedBody(MONDAY + "T09:15:00Z"));

            assertThat(response.statusCode()).as(response.body()).isEqualTo(201);
            JsonNode saved = json.readTree(response.body());
            assertThat(saved.get("weighing").get("weighedOn").asString()).isEqualTo(MONDAY);
            assertThat(saved.get("weighing").get("registeredAt").asString()).isEqualTo(MONDAY + "T09:15:00Z");
            assertThat(saved.get("line").get("weighings").get(0).get("registeredAt").asString())
                    .isEqualTo(MONDAY + "T09:15:00Z");
        }

        @Test
        void withoutTheTimeOnTheDeviceTheRuleIsStillTodayAndYesterday() throws Exception {
            assertThat(weighResponse(harvestedLineOn(MONDAY), 1, crate, 2_000).statusCode())
                    .isEqualTo(409);
        }

        @Test
        void aLineThatWasNotForThatDayOrTheDayBeforeWhenItWasMadeIsAConflict() throws Exception {
            assertThat(gardenerBrowser
                            .post(weighings(harvestedLineOn(WEDNESDAY)), waitedBody(MONDAY + "T09:15:00Z"))
                            .statusCode())
                    .isEqualTo(409);
        }

        @Test
        void olderThanFourteenDaysIsRejectedWithItsOwnStatus() throws Exception {
            assertThat(gardenerBrowser
                            .post(weighings(harvestedLineOn("2030-07-16")), waitedBody("2030-07-16T09:00:00Z"))
                            .statusCode())
                    .isEqualTo(422);
            assertThat(weighingsInDatabase()).isZero();
        }

        private String harvestedLineOn(String day) throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            moveTo(line, day);
            return line;
        }

        private String waitedBody(String registeredAt) {
            String body = weighingBody(1, crate, 2_000);
            return body.substring(0, body.length() - 1) + ",\"registeredAt\":\"" + registeredAt + "\"}";
        }
    }

    /** US-OF-02: what the offline queue sends says who made it, and another user's session cannot save it. */
    @Nested
    class SentForAnotherUser {

        private String line;
        private String lineWeighing;
        private String direct;
        private String correction;
        private String saved;

        @BeforeEach
        void aLineAndASavedWeighing() throws Exception {
            line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            lineWeighing = weighingBody(1, crate, 2_000);
            direct = "{\"idempotencyKey\":\"" + UUID.randomUUID() + "\",\"cropId\":\"" + spinach
                    + "\",\"customerId\":\"" + restaurantA + "\",\"grossGrams\":500}";
            correction = "{\"cropId\":\"" + spinach + "\",\"customerId\":\"" + restaurantA
                    + "\",\"containerId\":\"" + crate + "\",\"containerCount\":1,\"grossGrams\":2100}";
            saved = "/api/v1/weighings/"
                    + weigh(line, 1, crate, 2_000).get("weighing").get("id").asString();
        }

        @Test
        void nothingIsSavedCorrectedOrDeletedWhenAnotherUserIsLoggedIn() throws Exception {
            AppUser first = gardener;
            BrowserSession second = loggedIn(colleague("Second Gardener", Role.GARDENER));
            second.setRegisteredBy(first.getId());

            assertThat(second.post(weighings(line), lineWeighing).statusCode()).isEqualTo(412);
            assertThat(second.post("/api/v1/weighings", direct).statusCode()).isEqualTo(412);
            assertThat(second.put(saved, correction).statusCode()).isEqualTo(412);
            assertThat(second.delete(saved).statusCode()).isEqualTo(412);

            assertThat(weighingsInDatabase()).isEqualTo(1);
            assertThat(json.readTree(gardenerBrowser.get(saved + "/history").body()))
                    .hasSize(1);
        }

        @Test
        void theUserItWasMadeByAndARequestWithoutTheHeaderAreServedAsBefore() throws Exception {
            gardenerBrowser.setRegisteredBy(gardener.getId());
            assertThat(gardenerBrowser.post(weighings(line), lineWeighing).statusCode())
                    .isEqualTo(201);
            assertThat(gardenerBrowser.post("/api/v1/weighings", direct).statusCode())
                    .isEqualTo(201);
            gardenerBrowser.setRegisteredBy(null);
            assertThat(gardenerBrowser.put(saved, correction).statusCode()).isEqualTo(200);
            assertThat(gardenerBrowser.delete(saved).statusCode()).isEqualTo(204);
        }

        /** The value is compared and nothing else: it gives no access, and the session is the identity. */
        @Test
        void theHeaderNeverGivesAccess() throws Exception {
            BrowserSession nobody = new BrowserSession(port);
            nobody.get("/api/v1/auth/me");
            nobody.setRegisteredBy(gardener.getId());
            assertThat(nobody.post("/api/v1/weighings", direct).statusCode()).isEqualTo(401);

            AppUser kitchen = kitchenOf(restaurantA, "Another kitchen");
            BrowserSession kitchenBrowser = loggedIn(kitchen);
            kitchenBrowser.setRegisteredBy(kitchen.getId());
            assertThat(kitchenBrowser.post("/api/v1/weighings", direct).statusCode())
                    .isEqualTo(403);

            gardenerBrowser.setRegisteredBy(gardener.getId());
            assertThat(gardenerBrowser
                            .postWithCsrfHeader("/api/v1/weighings", direct, null)
                            .statusCode())
                    .isEqualTo(403);
            gardenerBrowser.setRegisteredBy("not-a-user");
            assertThat(gardenerBrowser.post("/api/v1/weighings", direct).statusCode())
                    .isEqualTo(412);
        }
    }

    /**
     * US-OF-02 AC12: a line that is weighed in full takes no new weighing, so the same harvest is not
     * counted twice when one gardener's weighing waits on a device while another weighs the line.
     */
    @Nested
    class WeighedInFull {

        @Test
        void aWeighingThatWaitedWhileAnotherWeighedTheLineIsAConflictAndCountsNothing() throws Exception {
            String line = harvestedLine(1);
            String waiting = weighingBody(UUID.randomUUID(), 1, crate, 2_000);
            BrowserSession second = loggedIn(colleague("Second Gardener", Role.GARDENER));
            assertThat(second.post(weighings(line), weighingBody(1, crate, 2_100)).statusCode())
                    .isEqualTo(201);

            HttpResponse<String> sentLater = gardenerBrowser.post(weighings(line), waiting);

            assertThat(sentLater.statusCode()).as(sentLater.body()).isEqualTo(409);
            assertThat(json.readTree(sentLater.body()).get("detail").asString()).isEqualTo("The line is weighed in full");
            assertThat(weighingsInDatabase()).isEqualTo(1);
            assertThat(json.readTree(adminBrowser
                                    .get("/api/v1/overview/totals?from=" + WEDNESDAY + "&to=" + WEDNESDAY)
                                    .body())
                            .toString())
                    .contains("\"netGrams\":1200");
        }

        /** The rule is about the line, not about having waited. */
        @Test
        void aWeighingMadeNowOnAFullLineIsAConflictToo() throws Exception {
            String line = harvestedLine(1);
            weigh(line, 1, crate, 2_000);

            assertThat(weighResponse(line, 1, crate, 2_000).statusCode()).isEqualTo(409);
        }

        @Test
        void theKeyIsLookedUpFirstSoSavingAgainFindsTheWeighingThatFilledTheLine() throws Exception {
            String line = harvestedLine(1);
            String body = weighingBody(UUID.randomUUID(), 1, crate, 2_000);
            assertThat(gardenerBrowser.post(weighings(line), body).statusCode()).isEqualTo(201);

            HttpResponse<String> again = gardenerBrowser.post(weighings(line), body);

            assertThat(again.statusCode()).as(again.body()).isEqualTo(200);
            assertThat(weighingsInDatabase()).isEqualTo(1);
        }

        /** Two devices send at the same moment: the line is locked, so only one of them fills it. */
        @Test
        void twoDevicesAtOnceGiveOneWeighing() throws Exception {
            String line = harvestedLine(1);
            BrowserSession second = loggedIn(colleague("Second Gardener", Role.GARDENER));
            try (ExecutorService devices = Executors.newFixedThreadPool(2)) {
                List<Future<HttpResponse<String>>> answers = devices.invokeAll(List.of(
                        () -> gardenerBrowser.post(weighings(line), weighingBody(1, crate, 2_000)),
                        () -> second.post(weighings(line), weighingBody(1, crate, 2_100))));

                assertThat(List.of(
                                answers.get(0).get().statusCode(),
                                answers.get(1).get().statusCode()))
                        .containsExactlyInAnyOrder(201, 409);
            }
            assertThat(weighingsInDatabase()).isEqualTo(1);
        }

        @Test
        void afterTheWeighingIsDeletedTheLineCanBeWeighedAgain() throws Exception {
            String line = harvestedLine(1);
            String first = weigh(line, 1, crate, 2_000).get("weighing").get("id").asString();
            String waiting = weighingBody(UUID.randomUUID(), 1, crate, 2_100);
            assertThat(gardenerBrowser.post(weighings(line), waiting).statusCode())
                    .isEqualTo(409);
            assertThat(gardenerBrowser.delete("/api/v1/weighings/" + first).statusCode())
                    .isEqualTo(204);

            HttpResponse<String> again = gardenerBrowser.post(weighings(line), waiting);

            assertThat(again.statusCode()).as(again.body()).isEqualTo(201);
        }

        /** What the rule does not catch: a partly weighed line, and weighings without a container. */
        @Test
        void aPartlyWeighedLineStillTakesMoreThanWasOrdered() throws Exception {
            String line = harvestedLine(3);
            weigh(line, 2, crate, 3_000);
            assertThat(weigh(line, 2, crate, 3_000).get("line").get("state").asString())
                    .isEqualTo("WEIGHED");

            String withoutContainer = "{\"idempotencyKey\":\"%s\",\"grossGrams\":500}";
            String other = harvestedLineFor(kitchenB);
            for (int i = 0; i < 2; i++) {
                assertThat(gardenerBrowser
                                .post(weighings(other), withoutContainer.formatted(UUID.randomUUID()))
                                .statusCode())
                        .isEqualTo(201);
            }
        }

        /** The first weighing was saved, only its answer was lost, and the second gardener corrected it. */
        @Test
        void reachedTheServerSoItIsOneWeighingWithTheNewestWeight() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);
            mark(line, true);
            String waiting = weighingBody(UUID.randomUUID(), 1, crate, 2_000);
            String id = json.readTree(gardenerBrowser.post(weighings(line), waiting).body())
                    .get("weighing")
                    .get("id")
                    .asString();
            BrowserSession second = loggedIn(colleague("Second Gardener", Role.GARDENER));
            HttpResponse<String> corrected = second.put(
                    "/api/v1/weighings/" + id,
                    "{\"cropId\":\"" + spinach + "\",\"customerId\":\"" + restaurantA + "\",\"containerId\":\"" + crate
                            + "\",\"containerCount\":1,\"grossGrams\":2100}");
            assertThat(corrected.statusCode()).as(corrected.body()).isEqualTo(200);

            HttpResponse<String> again = gardenerBrowser.post(weighings(line), waiting);

            assertThat(again.statusCode()).as(again.body()).isEqualTo(200);
            assertThat(weighingsInDatabase()).isEqualTo(1);
            assertThat(json.readTree(again.body()).get("weighing").get("netGrams").asInt()).isEqualTo(1_200);
            assertThat(gardenerBrowser.get("/api/v1/weighings/" + id + "/history").body())
                    .contains("Test Gardener", "Second Gardener");
        }

        private String harvestedLine(int crates) throws Exception {
            String line = order(kitchenA, WEDNESDAY, crates, crate, null);
            mark(line, true);
            return line;
        }

        private String harvestedLineFor(BrowserSession kitchen) throws Exception {
            String line = order(kitchen, WEDNESDAY, 1, crate, null);
            mark(line, true);
            return line;
        }
    }

    /** US-AU-04: only gardeners, and only their own organisation. */
    @Nested
    class Access {

        /** US-VE-04: the kitchen reads only orders and prices, and an admin is not a gardener. */
        @Test
        void kitchenAndAdminWithoutTheGardenerRoleCannotWeighOrCloseOrReadTheLinesToWeigh() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 3, crate, null);
            mark(line, true);
            weigh(line, 1, crate, 2_000);

            for (BrowserSession notGardener : List.of(kitchenA, adminBrowser)) {
                assertThat(notGardener.get(toWeighPath(WEDNESDAY)).statusCode()).isEqualTo(403);
                assertThat(notGardener.post(weighings(line), weighingBody(1, crate, 2_000)).statusCode())
                        .isEqualTo(403);
                assertThat(notGardener.put(closed(line), "{\"closed\":true}").statusCode())
                        .isEqualTo(403);
            }
            assertThat(weighingsInDatabase()).isEqualTo(1);
            assertThat(toWeigh(WEDNESDAY).get(0).get("closed").asBoolean()).isFalse();
        }

        /** US-AU-04. */
        @Test
        void aContainerFromAnotherOrganisationCannotBeWeighedIn() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String otherCrate = idOf(otherAdmin.post(
                    "/api/v1/containers", "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":900}"));
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);
            assertThat(markResponse(line, true).statusCode()).isEqualTo(200);

            assertThat(weighResponse(line, 1, otherCrate, 2_000).statusCode()).isEqualTo(404);
            assertThat(weighingsInDatabase()).isZero();
        }

        /** US-VE-04. */
        @Test
        void linesFromAnotherOrganisationAreNeverListedToWeighAndCannotBeWeighedOrClosed() throws Exception {
            String otherLine = otherOrganisationsLineToday();
            jdbc.sql("UPDATE order_line SET harvested_at = now(), harvested_by = entered_by WHERE id = ?")
                    .param(UUID.fromString(otherLine))
                    .update();

            assertThat(toWeigh(WEDNESDAY)).isEmpty();
            assertThat(weighResponse(otherLine, 1, crate, 2_000).statusCode()).isEqualTo(404);
            assertThat(closeResponse(otherLine, true).statusCode()).isEqualTo(404);
            assertThat(weighingsInDatabase()).isZero();
        }

        @Test
        void kitchenAndAdminWithoutTheGardenerRoleCannotReadOrMark() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);

            for (BrowserSession notGardener : List.of(kitchenA, adminBrowser)) {
                assertThat(notGardener.get(day(WEDNESDAY)).statusCode()).isEqualTo(403);
                assertThat(notGardener.put(harvested(line), "{\"harvested\":true}").statusCode())
                        .isEqualTo(403);
            }
            assertThat(harvest(WEDNESDAY).get("lines").get(0).get("harvested").asBoolean()).isFalse();
        }

        @Test
        void markingWithoutTheCsrfTokenIsRejected() throws Exception {
            String line = order(kitchenA, WEDNESDAY, 1, crate, null);

            assertThat(gardenerBrowser.putWithCsrfHeader(harvested(line), "{\"harvested\":true}", null)
                            .statusCode())
                    .isEqualTo(403);
        }

        @Test
        void linesFromAnotherOrganisationAreNeverReturnedAndCannotBeMarked() throws Exception {
            String otherLine = otherOrganisationsLineToday();

            assertThat(harvest(WEDNESDAY).get("lines")).isEmpty();
            assertThat(harvest(WEDNESDAY).has("nextDayWithLines")).isFalse();
            assertThat(markResponse(otherLine, true).statusCode()).isEqualTo(404);
        }
    }

    /** A second organisation with its own kitchen and plan, which orders 1 crate today. */
    private String otherOrganisationsLineToday() throws Exception {
        AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN);
        BrowserSession otherAdminBrowser = loggedIn(otherAdmin);
        BrowserSession otherGardener =
                loggedIn(testUsers.createIn(otherAdmin.getOrganisationId(), "Other Gardener", Role.GARDENER));
        String customer =
                idOf(otherAdminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant C\",\"invoiced\":true}"));
        AppUser kitchen = testUsers.createIn(otherAdmin.getOrganisationId(), "Kitchen C", Role.KITCHEN);
        assertThat(otherAdminBrowser
                        .put("/api/v1/users/" + kitchen.getId() + "/customer", "{\"customerId\":\"" + customer + "\"}")
                        .statusCode())
                .isEqualTo(200);
        String container = idOf(otherAdminBrowser.post(
                "/api/v1/containers", "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":900}"));
        String category = idOf(otherAdminBrowser.post("/api/v1/categories", "{\"name\":\"Roots\"}"));
        String crop = idOf(otherAdminBrowser.post(
                "/api/v1/crops",
                "{\"name\":\"Carrot\",\"categoryId\":\"" + category + "\",\"containerIds\":[\"" + container + "\"]}"));
        String otherPlan = idOf(otherGardener.post("/api/v1/harvest-plans", "{\"isoYear\":2030,\"isoWeek\":31}"));
        String item = idOf(otherGardener.post(
                "/api/v1/harvest-plans/" + otherPlan + "/items",
                "{\"cropId\":\"" + crop + "\",\"status\":\"IN_SEASON\",\"containerCount\":2,\"containerId\":\""
                        + container + "\"}"));
        HttpResponse<String> saved = loggedIn(kitchen)
                .put(
                        "/api/v1/orders/items/" + item + "/days/" + WEDNESDAY,
                        "{\"lines\":[{\"containerCount\":1,\"containerId\":\"" + container + "\"}]}");
        assertThat(saved.statusCode()).as(saved.body()).isEqualTo(200);
        return json.readTree(saved.body()).get("lines").get(0).get("id").asString();
    }

    /**
     * Sets the kitchen's one line for spinach on the day and returns its id. Each test orders at most
     * one line per kitchen and day.
     */
    private String order(BrowserSession kitchen, String day, int count, String containerId, String note)
            throws Exception {
        String line = "{\"containerCount\":" + count + ",\"containerId\":\"" + containerId + "\""
                + (note == null ? "" : ",\"note\":\"" + note + "\"") + "}";
        HttpResponse<String> saved = kitchen.put(cell(day), "{\"lines\":[" + line + "]}");
        assertThat(saved.statusCode()).as(saved.body()).isEqualTo(200);
        String customer = kitchen == kitchenA ? restaurantA : restaurantB;
        for (JsonNode savedLine : json.readTree(saved.body()).get("lines")) {
            if (savedLine.get("deliveryDate").asString().equals(day)
                    && savedLine.get("customerId").asString().equals(customer)) {
                return savedLine.get("id").asString();
            }
        }
        throw new AssertionError("The line was not saved");
    }

    /** Kitchens cannot order for past days, so a line for an earlier day is moved there in the database. */
    private void moveTo(String lineId, String day) {
        jdbc.sql("UPDATE order_line SET delivery_date = ?::date WHERE id = ?")
                .params(day, UUID.fromString(lineId))
                .update();
    }

    private JsonNode harvest(String day) throws Exception {
        HttpResponse<String> response = gardenerBrowser.get(day(day));
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private JsonNode mark(String lineId, boolean harvested) throws Exception {
        HttpResponse<String> response = markResponse(lineId, harvested);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private HttpResponse<String> markResponse(String lineId, boolean harvested) throws Exception {
        return gardenerBrowser.put(harvested(lineId), "{\"harvested\":" + harvested + "}");
    }

    private static String day(String day) {
        return "/api/v1/todays-harvest?day=" + day;
    }

    private JsonNode toWeigh(String day) throws Exception {
        HttpResponse<String> response = gardenerBrowser.get(toWeighPath(day));
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private JsonNode weigh(String lineId, int count, String containerId, int grossGrams) throws Exception {
        HttpResponse<String> response = weighResponse(lineId, count, containerId, grossGrams);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(201);
        return json.readTree(response.body());
    }

    private HttpResponse<String> weighResponse(String lineId, int count, String containerId, int grossGrams)
            throws Exception {
        return gardenerBrowser.post(weighings(lineId), weighingBody(count, containerId, grossGrams));
    }

    private JsonNode close(String lineId, boolean closed) throws Exception {
        HttpResponse<String> response = closeResponse(lineId, closed);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private HttpResponse<String> closeResponse(String lineId, boolean closed) throws Exception {
        return gardenerBrowser.put(closed(lineId), "{\"closed\":" + closed + "}");
    }

    /** The weighings of the test's organisation. The database is shared with the other tests. */
    private int weighingsInDatabase() {
        return jdbc.sql("SELECT count(*) FROM weighing WHERE organisation_id = ?")
                .param(admin.getOrganisationId())
                .query(Integer.class)
                .single();
    }

    private static String weighingBody(int count, String containerId, int grossGrams) {
        return weighingBody(UUID.randomUUID(), count, containerId, grossGrams);
    }

    private static String weighingBody(UUID key, int count, String containerId, int grossGrams) {
        return "{\"idempotencyKey\":\"" + key + "\",\"containerId\":\"" + containerId
                + "\",\"containerCount\":" + count + ",\"grossGrams\":" + grossGrams + "}";
    }

    private static String toWeighPath(String day) {
        return "/api/v1/todays-harvest/to-weigh?day=" + day;
    }

    private static String weighings(String lineId) {
        return "/api/v1/todays-harvest/lines/" + lineId + "/weighings";
    }

    private static String closed(String lineId) {
        return "/api/v1/todays-harvest/lines/" + lineId + "/closed";
    }

    private static String harvested(String lineId) {
        return "/api/v1/todays-harvest/lines/" + lineId + "/harvested";
    }

    private String cell(String day) {
        return "/api/v1/orders/items/" + spinachItem + "/days/" + day;
    }

    private static List<String> customersOf(JsonNode lines) {
        List<String> customers = new ArrayList<>();
        lines.forEach(line -> customers.add(line.get("customerId").asString()));
        return customers;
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
