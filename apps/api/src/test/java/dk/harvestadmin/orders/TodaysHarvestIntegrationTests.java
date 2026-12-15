package dk.harvestadmin.orders;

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
 * US-DH-01 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 *
 * <p>Today is Wednesday 31 July 2030 in Danish time. Week 31 has a plan with "Spinach" in "Crate"
 * and "Half crate", and two kitchens order from it.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TodaysHarvestIntegrationTests.FixedClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class TodaysHarvestIntegrationTests {

    private static final String TUESDAY = "2030-07-30";
    private static final String WEDNESDAY = "2030-07-31";
    private static final String THURSDAY = "2030-08-01";
    private static final String MONDAY = "2030-07-29";

    @TestConfiguration
    static class FixedClock {

        @Bean
        @Primary
        Clock fixedClock() {
            return Clock.fixed(Instant.parse(WEDNESDAY + "T08:00:00Z"), ZoneId.of("Europe/Copenhagen"));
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
            assertThat(gardenerBrowser.put(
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
                    "{\"cropId\":\"" + spinach + "\",\"customerId\":\"" + restaurantA
                            + "\",\"grossGrams\":2500,\"weighedOn\":\"" + WEDNESDAY + "\"}"));

            JsonNode harvestedLine = harvest(WEDNESDAY).get("lines").get(0);
            JsonNode kitchensWeek = json.readTree(kitchenA.get("/api/v1/orders/weeks/2030/31").body());

            assertThat(harvestedLine.get("containerCount").asInt()).isEqualTo(3);
            assertThat(harvestedLine.get("containerId").asString()).isEqualTo(crate);
            assertThat(kitchensWeek.get("deliveredSoFar").decimalValue()).isEqualByComparingTo("100.00");
        }
    }

    /** US-AU-04: only gardeners, and only their own organisation. */
    @Nested
    class Access {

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
