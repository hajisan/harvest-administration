package dk.harvestadmin.harvestplans;

import static org.assertj.core.api.Assertions.assertThat;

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
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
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
 * US-HL-04 against the running application and a real PostgreSQL database: a status or a quantity is
 * set on several crops of the week's plan together. Roles and organisation scope follow US-AU-04.
 *
 * <p>Open weeks are in 2030, closed weeks in 2020, so the tests do not depend on today's date.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ChangeHarvestPlanItemsIntegrationTests {

    private static final String PLANS = "/api/v1/harvest-plans";
    private static final String TUESDAY = "2030-07-23";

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

    private AppUser gardener;
    private BrowserSession gardenerBrowser;
    private BrowserSession adminBrowser;
    private String category;
    private String crate;
    private String tub;
    private final List<String> crops = new ArrayList<>();
    private String plan;

    /** Five crops in crates, each in season with 2 × crate and a note. */
    @BeforeEach
    void logInAsGardenerWithFiveCropsOnThePlanForWeek30() throws Exception {
        AppUser admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardener = testUsers.createIn(admin.getOrganisationId(), "Test Gardener", Role.GARDENER);
        gardenerBrowser = loggedIn(gardener);
        category = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        crate = container(adminBrowser, "Crate", "CRATE");
        tub = container(adminBrowser, "Tub", "TUB");
        for (String name : List.of("Spinach", "Kale", "Dill", "Chard", "Rocket")) {
            crops.add(crop(adminBrowser, category, name, crate));
        }
        plan = idOf(gardenerBrowser.post(PLANS, "{\"isoYear\":2030,\"isoWeek\":30}"));
        for (String crop : crops) {
            addToPlan(crop);
        }
    }

    @Test
    void ac1FiveCropsGetPauseAndKeepTheirQuantityAndNote() throws Exception {
        HttpResponse<String> changed = gardenerBrowser.patch(batch(plan), status(crops, "PAUSE"));

        assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
        JsonNode answer = json.readTree(changed.body());
        assertThat(cropIds(answer.get("changed"))).containsExactlyElementsOf(crops);
        assertThat(answer.get("notChangedCropIds")).isEmpty();
        JsonNode items = planItems();
        assertThat(items).hasSize(5);
        for (JsonNode item : items) {
            assertItem(item, "PAUSE", 2, crate);
        }
    }

    @Test
    void ac1ACropThatIsNotChosenIsNotChanged() throws Exception {
        gardenerBrowser.patch(batch(plan), status(crops.subList(0, 4), "FINISHED"));

        assertItem(itemOf(crops.get(4)), "IN_SEASON", 2, crate);
    }

    @Test
    void ac2AllGetTheQuantityExceptACropThatCannotUseTheContainerWhichIsNamed() throws Exception {
        linkContainers(crops.get(0), "Spinach", crate, tub);
        linkContainers(crops.get(1), "Kale", crate, tub);
        String dill = crops.get(2);

        HttpResponse<String> changed =
                gardenerBrowser.patch(batch(plan), quantity(List.of(crops.get(0), dill, crops.get(1)), 6, tub));

        assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
        JsonNode answer = json.readTree(changed.body());
        assertThat(cropIds(answer.get("changed"))).containsExactly(crops.get(0), crops.get(1));
        assertThat(answer.get("notChangedCropIds")).hasSize(1);
        assertThat(answer.get("notChangedCropIds").get(0).asString()).isEqualTo(dill);
        assertItem(itemOf(crops.get(0)), "IN_SEASON", 6, tub);
        assertItem(itemOf(crops.get(1)), "IN_SEASON", 6, tub);
        assertItem(itemOf(dill), "IN_SEASON", 2, crate);
    }

    /** The answer names it, although the gardener's screen still showed the container. */
    @Test
    void ac2AContainerUnlinkedAfterThePageWasOpenedIsNamedInTheAnswer() throws Exception {
        linkContainers(crops.get(0), "Spinach", crate, tub);
        linkContainers(crops.get(1), "Kale", crate, tub);
        linkContainers(crops.get(1), "Kale", crate);

        JsonNode answer = json.readTree(gardenerBrowser
                .patch(batch(plan), quantity(crops.subList(0, 2), 3, tub))
                .body());

        assertThat(cropIds(answer.get("changed"))).containsExactly(crops.get(0));
        assertThat(answer.get("notChangedCropIds").get(0).asString()).isEqualTo(crops.get(1));
    }

    @Test
    void ac2AContainerInAnotherOrganisationCannotBeUsedByAnyCrop() throws Exception {
        BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
        String theirCrate = container(otherAdmin, "Crate", "CRATE");

        JsonNode answer = json.readTree(
                gardenerBrowser.patch(batch(plan), quantity(crops, 3, theirCrate)).body());

        assertThat(answer.get("changed")).isEmpty();
        assertThat(answer.get("notChangedCropIds")).hasSize(5);
        assertItem(itemOf(crops.getFirst()), "IN_SEASON", 2, crate);
    }

    @Test
    void anInvalidRequestIsRejectedAndNothingIsChanged() throws Exception {
        String spinach = crops.getFirst();
        for (String body : List.of(
                status(List.of(), "PAUSE"),
                status(List.of(spinach, spinach), "PAUSE"),
                "{\"cropIds\":[null],\"status\":\"PAUSE\"}",
                "{\"cropIds\":[\"" + spinach + "\"]}",
                "{\"cropIds\":[\"" + spinach + "\"],\"containerCount\":3}",
                "{\"cropIds\":[\"" + spinach + "\"],\"status\":\"PAUSE\",\"containerCount\":3,\"containerId\":\""
                        + crate + "\"}",
                quantity(List.of(spinach), 0, crate),
                quantity(List.of(spinach), 1000, crate))) {
            assertThat(gardenerBrowser.patch(batch(plan), body).statusCode()).as(body).isEqualTo(400);
        }
        assertItem(itemOf(spinach), "IN_SEASON", 2, crate);
    }

    /** Neither overwrites the other, because each request only carries what it changes. */
    @Test
    void twoGardenersSettingStatusAndQuantityAtOnceKeepBoth() throws Exception {
        BrowserSession colleague = colleague();

        CompletableFuture<HttpResponse<String>> pause = inBackground(gardenerBrowser, status(crops, "PAUSE"));
        CompletableFuture<HttpResponse<String>> seven = inBackground(colleague, quantity(crops.reversed(), 7, crate));

        assertThat(Stream.of(pause, seven).map(sent -> sent.join().statusCode())).containsOnly(200);
        for (JsonNode item : planItems()) {
            assertItem(item, "PAUSE", 7, crate);
        }
    }

    /** Sent in opposite orders many times: the rows are locked in one order, so none is a deadlock. */
    @Test
    void twoGardenersChangingTheSameCropsInOppositeOrdersNeverLockEachOtherOut() throws Exception {
        BrowserSession colleague = colleague();

        for (int round = 0; round < 10; round++) {
            CompletableFuture<HttpResponse<String>> pause = inBackground(gardenerBrowser, status(crops, "PAUSE"));
            CompletableFuture<HttpResponse<String>> finish =
                    inBackground(colleague, status(crops.reversed(), "FINISHED"));

            assertThat(Stream.of(pause, finish).map(sent -> sent.join().statusCode())).containsOnly(200);
            assertThat(statuses()).as("one of them won for every crop").hasSize(5).containsOnly(statuses().getFirst());
        }
    }

    /** What another gardener saves on one crop meanwhile is read before the change, not overwritten. */
    @Test
    void aStatusKeepsTheQuantityAndNoteAnotherGardenerIsSavingMeanwhile() throws Exception {
        String spinach = crops.getFirst();

        HttpResponse<String> changed = transaction.execute(status -> {
            jdbc.sql("UPDATE harvest_plan_item SET container_count = 9, note = 'Theirs'"
                            + " WHERE harvest_plan_id = ? AND crop_id = ?")
                    .params(UUID.fromString(plan), UUID.fromString(spinach))
                    .update();
            return waitingInBackground(status(crops, "PAUSE"));
        }).join();

        assertThat(changed.statusCode()).isEqualTo(200);
        JsonNode item = itemOf(spinach);
        assertThat(item.get("status").asString()).isEqualTo("PAUSE");
        assertThat(item.get("containerCount").asInt()).isEqualTo(9);
        assertThat(item.get("note").asString()).isEqualTo("Theirs");
    }

    @Test
    void aCropRemovedMeanwhileIsNamedAndNoneAreChanged() throws Exception {
        String dill = crops.get(2);

        // Another gardener has removed dill but not committed when the five are changed.
        HttpResponse<String> changed = transaction.execute(status -> {
            jdbc.sql("UPDATE harvest_plan_item SET deleted_at = now(), deleted_by = ?"
                            + " WHERE harvest_plan_id = ? AND crop_id = ?")
                    .params(gardener.getId(), UUID.fromString(plan), UUID.fromString(dill))
                    .update();
            return waitingInBackground(status(crops, "PAUSE"));
        }).join();

        assertThat(changed.statusCode()).as(changed.body()).isEqualTo(409);
        JsonNode problem = json.readTree(changed.body());
        assertThat(problem.get("detail").asString()).isEqualTo(HarvestPlanService.CROPS_NOT_CHANGED);
        assertThat(problem.get("removedCropIds")).hasSize(1);
        assertThat(problem.get("removedCropIds").get(0).asString()).isEqualTo(dill);
        assertThat(cropIds(planItems())).doesNotContain(dill).hasSize(4);
        assertThat(statuses()).containsOnly("IN_SEASON");
    }

    @Test
    void aClosedWeekAnswers409AndNothingIsChanged() throws Exception {
        UUID closedPlan = jdbc.sql(
                        "INSERT INTO harvest_plan (organisation_id, iso_year, iso_week) VALUES (?, 2020, 30) RETURNING id")
                .param(gardener.getOrganisationId())
                .query(UUID.class)
                .single();
        jdbc.sql("INSERT INTO harvest_plan_item (organisation_id, harvest_plan_id, crop_id, status)"
                        + " VALUES (?, ?, ?, 'IN_SEASON')")
                .params(gardener.getOrganisationId(), closedPlan, UUID.fromString(crops.getFirst()))
                .update();

        HttpResponse<String> changed =
                gardenerBrowser.patch(batch(closedPlan.toString()), status(crops.subList(0, 1), "PAUSE"));

        assertThat(changed.statusCode()).isEqualTo(409);
        JsonNode problem = json.readTree(changed.body());
        assertThat(problem.get("detail").asString()).isEqualTo(HarvestPlanService.WEEK_CLOSED);
        assertThat(problem.has("removedCropIds")).isFalse();
        JsonNode item = json.readTree(gardenerBrowser.get(PLANS + "/" + closedPlan).body())
                .get("items")
                .get(0);
        assertThat(item.get("status").asString()).isEqualTo("IN_SEASON");
    }

    /** The same rule as for one crop: orders stand, whatever is changed on the plan. */
    @Test
    void ordersAreKeptWhenTheirCropIsPausedOrGetsLessThanOrdered() throws Exception {
        BrowserSession kitchen = kitchen();
        order(kitchen, crops.getFirst(), 2);

        assertThat(gardenerBrowser.patch(batch(plan), quantity(crops, 1, crate)).statusCode()).isEqualTo(200);
        assertThat(gardenerBrowser.patch(batch(plan), status(crops, "PAUSE")).statusCode()).isEqualTo(200);

        JsonNode rows = json.readTree(kitchen.get("/api/v1/orders/weeks/2030/30").body()).get("crops");
        for (JsonNode row : rows) {
            boolean ordered = row.get("cropId").asString().equals(crops.getFirst());
            assertThat(row.get("status").asString()).isEqualTo("PAUSE");
            assertThat(row.get("orderable").asBoolean()).isFalse();
            assertThat(row.get("lines")).hasSize(ordered ? 1 : 0);
            if (ordered) {
                assertThat(row.get("left").get("numerator").asLong()).as("above the plan").isEqualTo(-1);
            }
        }
    }

    @Test
    void theOrderedCropsAreThoseWithOrdersThatAreNotCancelled() throws Exception {
        BrowserSession kitchen = kitchen();
        order(kitchen, crops.get(0), 2);
        order(kitchen, crops.get(1), 1);
        cancelOrder(kitchen, crops.get(1));

        JsonNode ordered = orderedCrops(gardenerBrowser, plan);

        assertThat(ordered).hasSize(1);
        assertThat(ordered.get(0).asString()).isEqualTo(crops.get(0));
    }

    @Test
    void aPlanWithoutCropsHasNoOrderedCrops() throws Exception {
        String empty = idOf(gardenerBrowser.post(PLANS, "{\"isoYear\":2030,\"isoWeek\":40}"));

        assertThat(orderedCrops(gardenerBrowser, empty)).isEmpty();
    }

    @Test
    void usAu04OnlyGardenersCanChangeSeveralCropsOrSeeWhichAreOrdered() throws Exception {
        for (Role role : List.of(Role.KITCHEN, Role.ADMIN)) {
            BrowserSession browser =
                    loggedIn(testUsers.createIn(gardener.getOrganisationId(), "Test " + role, role));
            assertThat(browser.patch(batch(plan), status(crops, "PAUSE")).statusCode())
                    .as(role.name())
                    .isEqualTo(403);
            assertThat(browser.get(PLANS + "/" + plan + "/ordered-crops").statusCode())
                    .as(role.name())
                    .isEqualTo(403);
        }
        assertThat(new BrowserSession(port).get(PLANS + "/" + plan + "/ordered-crops").statusCode()).isEqualTo(401);
        assertThat(gardenerBrowser
                        .patchWithCsrfHeader(batch(plan), status(crops, "PAUSE"), null)
                        .statusCode())
                .isEqualTo(403);
        assertThat(statuses()).containsOnly("IN_SEASON");
    }

    @Test
    void usAu04APlanOrACropInAnotherOrganisationAnswers404() throws Exception {
        AppUser otherAdminUser = testUsers.create("Other Admin", Role.ADMIN);
        BrowserSession otherAdmin = loggedIn(otherAdminUser);
        BrowserSession otherGardener =
                loggedIn(testUsers.createIn(otherAdminUser.getOrganisationId(), "Other Gardener", Role.GARDENER));
        String theirCategory = idOf(otherAdmin.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        String theirCrate = container(otherAdmin, "Crate", "CRATE");
        String theirCrop = crop(otherAdmin, theirCategory, "Spinach", theirCrate);
        String theirPlan = idOf(otherGardener.post(PLANS, "{\"isoYear\":2030,\"isoWeek\":30}"));

        assertThat(gardenerBrowser.patch(batch(theirPlan), status(crops, "PAUSE")).statusCode()).isEqualTo(404);
        assertThat(gardenerBrowser.get(PLANS + "/" + theirPlan + "/ordered-crops").statusCode()).isEqualTo(404);
        assertThat(gardenerBrowser
                        .patch(batch(plan), status(List.of(crops.getFirst(), theirCrop), "PAUSE"))
                        .statusCode())
                .isEqualTo(404);
        assertThat(statuses()).containsOnly("IN_SEASON");
    }

    /** Sent while the caller's transaction holds a row, and still waiting for it. */
    private CompletableFuture<HttpResponse<String>> waitingInBackground(String body) {
        CompletableFuture<HttpResponse<String>> sent = inBackground(gardenerBrowser, body);
        try {
            Thread.sleep(300);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        assertThat(sent).as("waits for the other gardener").isNotDone();
        return sent;
    }

    private CompletableFuture<HttpResponse<String>> inBackground(BrowserSession browser, String body) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                return browser.patch(batch(plan), body);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });
    }

    private static String batch(String planId) {
        return PLANS + "/" + planId + "/items/batch";
    }

    private static String status(List<String> cropIds, String status) {
        return "{\"cropIds\":" + jsonList(cropIds) + ",\"status\":\"" + status + "\"}";
    }

    private static String quantity(List<String> cropIds, int count, String containerId) {
        return "{\"cropIds\":" + jsonList(cropIds) + ",\"containerCount\":" + count + ",\"containerId\":\""
                + containerId + "\"}";
    }

    private static String jsonList(List<String> ids) {
        return ids.stream().map(id -> "\"" + id + "\"").collect(Collectors.joining(",", "[", "]"));
    }

    private void addToPlan(String cropId) throws Exception {
        idOf(gardenerBrowser.post(
                PLANS + "/" + plan + "/items",
                "{\"cropId\":\"" + cropId + "\",\"status\":\"IN_SEASON\",\"containerCount\":2,\"containerId\":\"" + crate
                        + "\",\"note\":\"Our note\"}"));
    }

    private static void assertItem(JsonNode item, String status, int count, String containerId) {
        assertThat(item.get("status").asString()).isEqualTo(status);
        assertThat(item.get("containerCount").asInt()).isEqualTo(count);
        assertThat(item.get("containerId").asString()).isEqualTo(containerId);
        assertThat(item.get("note").asString()).isEqualTo("Our note");
    }

    private JsonNode planItems() throws Exception {
        return json.readTree(gardenerBrowser.get(PLANS + "/" + plan).body()).get("items");
    }

    private JsonNode itemOf(String cropId) throws Exception {
        for (JsonNode item : planItems()) {
            if (item.get("cropId").asString().equals(cropId)) {
                return item;
            }
        }
        throw new AssertionError("Not on the plan: " + cropId);
    }

    private List<String> statuses() throws Exception {
        List<String> statuses = new ArrayList<>();
        planItems().forEach(item -> statuses.add(item.get("status").asString()));
        return statuses;
    }

    private static List<String> cropIds(JsonNode items) {
        List<String> ids = new ArrayList<>();
        items.forEach(item -> ids.add(item.get("cropId").asString()));
        return ids;
    }

    private JsonNode orderedCrops(BrowserSession browser, String planId) throws Exception {
        HttpResponse<String> response = browser.get(PLANS + "/" + planId + "/ordered-crops");
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body()).get("cropIds");
    }

    private void order(BrowserSession kitchen, String cropId, int count) throws Exception {
        saveOrder(kitchen, cropId, "{\"containerCount\":" + count + ",\"containerId\":\"" + crate + "\"}");
    }

    private void cancelOrder(BrowserSession kitchen, String cropId) throws Exception {
        saveOrder(kitchen, cropId, "");
    }

    private void saveOrder(BrowserSession kitchen, String cropId, String line) throws Exception {
        HttpResponse<String> saved = kitchen.put(
                "/api/v1/orders/items/" + itemOf(cropId).get("id").asString() + "/days/" + TUESDAY,
                "{\"lines\":[" + line + "]}");
        assertThat(saved.statusCode()).as(saved.body()).isEqualTo(200);
    }

    private BrowserSession kitchen() throws Exception {
        String customer =
                idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant A\",\"invoiced\":true}"));
        AppUser kitchen = testUsers.createIn(gardener.getOrganisationId(), "Test Kitchen", Role.KITCHEN);
        HttpResponse<String> linked = adminBrowser.put(
                "/api/v1/users/" + kitchen.getId() + "/customer", "{\"customerId\":\"" + customer + "\"}");
        assertThat(linked.statusCode()).as(linked.body()).isEqualTo(200);
        return loggedIn(kitchen);
    }

    private BrowserSession colleague() throws Exception {
        return loggedIn(testUsers.createIn(gardener.getOrganisationId(), "Test Colleague", Role.GARDENER));
    }

    private String container(BrowserSession admin, String name, String icon) throws Exception {
        return idOf(admin.post(
                "/api/v1/containers", "{\"name\":\"" + name + "\",\"icon\":\"" + icon + "\",\"tareGrams\":900}"));
    }

    private String crop(BrowserSession admin, String categoryId, String name, String... containerIds)
            throws Exception {
        return idOf(admin.post("/api/v1/crops", cropJson(categoryId, name, containerIds)));
    }

    private void linkContainers(String cropId, String name, String... containerIds) throws Exception {
        HttpResponse<String> changed =
                adminBrowser.put("/api/v1/crops/" + cropId, cropJson(category, name, containerIds));
        assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
    }

    private static String cropJson(String categoryId, String name, String... containerIds) {
        return "{\"name\":\"" + name + "\",\"categoryId\":\"" + categoryId + "\",\"containerIds\":"
                + jsonList(List.of(containerIds)) + "}";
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
