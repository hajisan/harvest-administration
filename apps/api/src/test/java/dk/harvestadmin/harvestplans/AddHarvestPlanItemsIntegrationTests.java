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
 * US-HL-07 AC4 against the running application and a real PostgreSQL database: several crops are
 * added to the week's plan together, or none of them. Roles and organisation scope follow US-AU-04.
 *
 * <p>Open weeks are in 2030, closed weeks in 2020, so the tests do not depend on today's date.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AddHarvestPlanItemsIntegrationTests {

    private static final String PLANS = "/api/v1/harvest-plans";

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
    private String crate;
    private final List<String> crops = new ArrayList<>();
    private String plan;

    @BeforeEach
    void logInAsGardenerWithFiveCropsAndAPlanForWeek30() throws Exception {
        AppUser admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardener = testUsers.createIn(admin.getOrganisationId(), "Test Gardener", Role.GARDENER);
        gardenerBrowser = loggedIn(gardener);
        String category = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        crate = idOf(adminBrowser.post(
                "/api/v1/containers", "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":900}"));
        for (String name : List.of("Spinach", "Kale", "Dill", "Chard", "Rocket")) {
            crops.add(crop(adminBrowser, category, name, crate));
        }
        plan = idOf(gardenerBrowser.post(PLANS, "{\"isoYear\":2030,\"isoWeek\":30}"));
    }

    @Test
    void ac4AddsFiveCropsAtOnceAsNewWithoutAQuantity() throws Exception {
        HttpResponse<String> added = gardenerBrowser.post(batch(plan), newCrops(crops));

        assertThat(added.statusCode()).as(added.body()).isEqualTo(201);
        assertThat(cropIds(json.readTree(added.body()))).containsExactlyElementsOf(crops);
        JsonNode items = planItems();
        assertThat(cropIds(items)).containsExactlyInAnyOrderElementsOf(crops);
        for (JsonNode item : items) {
            assertThat(item.get("status").asString()).isEqualTo("NEW");
            assertThat(item.has("containerCount")).isFalse();
            assertThat(item.has("containerId")).isFalse();
        }
    }

    @Test
    void ac4StatusQuantityAndNoteAreSavedWhenSent() throws Exception {
        HttpResponse<String> added = gardenerBrowser.post(
                batch(plan),
                "{\"items\":[{\"cropId\":\"" + crops.getFirst() + "\",\"status\":\"IN_SEASON\",\"containerCount\":3,"
                        + "\"containerId\":\"" + crate + "\",\"note\":\"Small leaves\"}]}");

        assertThat(added.statusCode()).as(added.body()).isEqualTo(201);
        JsonNode item = planItems().get(0);
        assertThat(item.get("status").asString()).isEqualTo("IN_SEASON");
        assertThat(item.get("containerCount").asInt()).isEqualTo(3);
        assertThat(item.get("note").asString()).isEqualTo("Small leaves");
    }

    @Test
    void ac4AnArchivedCropAndACropOnThePlanAreNamedAndNoneAreAdded() throws Exception {
        String onPlan = crops.get(1);
        String archived = crops.get(3);
        assertThat(gardenerBrowser.post(batch(plan), newCrops(List.of(onPlan))).statusCode()).isEqualTo(201);
        assertThat(adminBrowser.post("/api/v1/crops/" + archived + "/archive", "").statusCode()).isEqualTo(200);

        HttpResponse<String> added = gardenerBrowser.post(batch(plan), newCrops(crops));

        assertThat(added.statusCode()).isEqualTo(409);
        JsonNode problem = json.readTree(added.body());
        assertThat(problem.get("detail").asString()).isEqualTo(HarvestPlanService.CROPS_NOT_ADDED);
        JsonNode rejected = problem.get("crops");
        assertThat(cropIds(rejected)).containsExactly(onPlan, archived);
        assertThat(rejected.get(0).get("reason").asString()).isEqualTo("ON_PLAN");
        assertThat(rejected.get(1).get("reason").asString()).isEqualTo("ARCHIVED");
        assertThat(cropIds(planItems())).containsExactly(onPlan);
    }

    @Test
    void ac4AContainerOfAnotherCropRejectsThemAll() throws Exception {
        String body = "{\"items\":[" + newCrop(crops.get(0)) + ",{\"cropId\":\"" + crops.get(1)
                + "\",\"status\":\"NEW\",\"containerCount\":1,\"containerId\":\"" + UUID.randomUUID() + "\"}]}";

        assertThat(gardenerBrowser.post(batch(plan), body).statusCode()).isEqualTo(400);
        assertThat(planItems()).isEmpty();
    }

    @Test
    void anEmptyListACropTwiceAndAMissingStatusAreRejected() throws Exception {
        String spinach = crops.getFirst();

        assertThat(gardenerBrowser.post(batch(plan), "{\"items\":[]}").statusCode()).isEqualTo(400);
        assertThat(gardenerBrowser.post(batch(plan), "{\"items\":[null]}").statusCode()).isEqualTo(400);
        assertThat(gardenerBrowser.post(batch(plan), newCrops(List.of(spinach, spinach))).statusCode()).isEqualTo(400);
        assertThat(gardenerBrowser.post(batch(plan), "{\"items\":[{\"cropId\":\"" + spinach + "\"}]}").statusCode())
                .isEqualTo(400);
        assertThat(planItems()).isEmpty();
    }

    @Test
    void ac4ACropAnotherGardenerIsAddingMeanwhileIsNamed() throws Exception {
        String spinach = crops.getFirst();

        // Another gardener has added spinach but not committed when the five are sent.
        HttpResponse<String> added = transaction.execute(status -> {
            jdbc.sql("INSERT INTO harvest_plan_item (organisation_id, harvest_plan_id, crop_id, status)"
                            + " VALUES (?, ?, ?, 'NEW')")
                    .params(gardener.getOrganisationId(), UUID.fromString(plan), UUID.fromString(spinach))
                    .update();
            CompletableFuture<HttpResponse<String>> batch = sendInBackground(crops);
            pause();
            assertThat(batch).as("waits for the other gardener").isNotDone();
            return batch;
        }).join();

        assertThat(added.statusCode()).as(added.body()).isEqualTo(409);
        assertThat(cropIds(json.readTree(added.body()).get("crops"))).containsExactly(spinach);
        assertThat(cropIds(planItems())).containsExactly(spinach);
    }

    @Test
    void ac4TwoGardenersAddingTheSameCropsAtOnceGiveThemOnce() throws Exception {
        CompletableFuture<HttpResponse<String>> first = sendInBackground(crops);
        CompletableFuture<HttpResponse<String>> second = sendInBackground(crops.reversed());

        assertThat(Stream.of(first, second).map(sent -> sent.join().statusCode())).containsExactlyInAnyOrder(201, 409);
        assertThat(cropIds(planItems())).containsExactlyInAnyOrderElementsOf(crops);
    }

    @Test
    void aClosedWeekAnswers409WithoutCrops() throws Exception {
        String closedPlan = jdbc.sql(
                        "INSERT INTO harvest_plan (organisation_id, iso_year, iso_week) VALUES (?, 2020, 30) RETURNING id")
                .param(gardener.getOrganisationId())
                .query(UUID.class)
                .single()
                .toString();

        HttpResponse<String> added = gardenerBrowser.post(batch(closedPlan), newCrops(crops));

        assertThat(added.statusCode()).isEqualTo(409);
        JsonNode problem = json.readTree(added.body());
        assertThat(problem.get("detail").asString()).isEqualTo(HarvestPlanService.WEEK_CLOSED);
        assertThat(problem.has("crops")).isFalse();
    }

    @Test
    void usAu04OnlyGardenersCanAddCrops() throws Exception {
        for (Role role : List.of(Role.KITCHEN, Role.ADMIN)) {
            BrowserSession browser =
                    loggedIn(testUsers.createIn(gardener.getOrganisationId(), "Test " + role, role));
            assertThat(browser.post(batch(plan), newCrops(crops)).statusCode()).as(role.name()).isEqualTo(403);
        }
        assertThat(new BrowserSession(port).post(batch(plan), newCrops(crops)).statusCode()).isIn(401, 403);
        assertThat(gardenerBrowser.postWithCsrfHeader(batch(plan), newCrops(crops), null).statusCode())
                .isEqualTo(403);
        assertThat(planItems()).isEmpty();
    }

    @Test
    void usAu04APlanOrACropInAnotherOrganisationAnswers404() throws Exception {
        AppUser otherAdminUser = testUsers.create("Other Admin", Role.ADMIN);
        BrowserSession otherAdmin = loggedIn(otherAdminUser);
        BrowserSession otherGardener =
                loggedIn(testUsers.createIn(otherAdminUser.getOrganisationId(), "Other Gardener", Role.GARDENER));
        String theirCategory = idOf(otherAdmin.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        String theirCrate = idOf(otherAdmin.post(
                "/api/v1/containers", "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":900}"));
        String theirCrop = crop(otherAdmin, theirCategory, "Spinach", theirCrate);
        String theirPlan = idOf(otherGardener.post(PLANS, "{\"isoYear\":2030,\"isoWeek\":30}"));

        assertThat(gardenerBrowser.post(batch(theirPlan), newCrops(crops)).statusCode()).isEqualTo(404);
        assertThat(gardenerBrowser.post(batch(plan), newCrops(List.of(crops.getFirst(), theirCrop))).statusCode())
                .isEqualTo(404);

        assertThat(planItems()).isEmpty();
        assertThat(json.readTree(otherGardener.get(PLANS + "/" + theirPlan).body()).get("items")).isEmpty();
    }

    private CompletableFuture<HttpResponse<String>> sendInBackground(List<String> cropIds) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                return gardenerBrowser.post(batch(plan), newCrops(cropIds));
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });
    }

    private static void pause() {
        try {
            Thread.sleep(300);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static String batch(String planId) {
        return PLANS + "/" + planId + "/items/batch";
    }

    private static String newCrops(List<String> cropIds) {
        return "{\"items\":["
                + String.join(",", cropIds.stream().map(AddHarvestPlanItemsIntegrationTests::newCrop).toList()) + "]}";
    }

    private static String newCrop(String cropId) {
        return "{\"cropId\":\"" + cropId + "\",\"status\":\"NEW\"}";
    }

    private JsonNode planItems() throws Exception {
        return json.readTree(gardenerBrowser.get(PLANS + "/" + plan).body()).get("items");
    }

    private static List<String> cropIds(JsonNode items) {
        List<String> ids = new ArrayList<>();
        items.forEach(item -> ids.add(item.get("cropId").asString()));
        return ids;
    }

    private String crop(BrowserSession admin, String categoryId, String name, String containerId) throws Exception {
        return idOf(admin.post(
                "/api/v1/crops",
                "{\"name\":\"" + name + "\",\"categoryId\":\"" + categoryId + "\",\"containerIds\":[\"" + containerId
                        + "\"]}"));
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
