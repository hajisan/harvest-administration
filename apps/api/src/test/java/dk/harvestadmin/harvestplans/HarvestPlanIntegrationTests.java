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
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-HL-01 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 *
 * <p>The plans copied from are given their items directly in the database, so these tests do not
 * depend on the item endpoints of US-HL-02. Open weeks are in 2030 and later, closed weeks in 2020, so the
 * tests do not depend on today's date.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class HarvestPlanIntegrationTests {

    private static final String PLANS = "/api/v1/harvest-plans";

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private JdbcClient jdbc;

    private AppUser gardener;
    private BrowserSession gardenerBrowser;
    private BrowserSession adminBrowser;
    private String crate;
    private String spinach;
    private String kale;

    @BeforeEach
    void logInAsGardenerWithCropsAndAContainer() throws Exception {
        AppUser admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardener = testUsers.createIn(admin.getOrganisationId(), "Test Gardener", Role.GARDENER);
        gardenerBrowser = loggedIn(gardener);
        String category = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        crate = idOf(adminBrowser.post("/api/v1/containers", "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":900}"));
        spinach = crop(adminBrowser, category, "Spinach");
        kale = crop(adminBrowser, category, "Kale");
    }

    /** AC1: a new week is a copy of the week before, with items of its own. */
    @Nested
    class CopyOfLastWeek {

        @Test
        void copiesCropsStatusesAndQuantitiesFromLastWeek() throws Exception {
            String week30 = create(gardenerBrowser, 2030, 30);
            item(week30, spinach, "IN_SEASON", 3, crate);
            item(week30, kale, "PAUSE", null, null);

            JsonNode week31 = json.readTree(gardenerBrowser.post(PLANS, weekJson(2030, 31)).body());

            assertThat(itemsOf(week31))
                    .containsExactlyInAnyOrder(
                            spinach + " IN_SEASON 3 " + crate, kale + " PAUSE null null");
        }

        @Test
        void copiedItemsAreNewRowsInAnOpenWeek() throws Exception {
            String week30 = create(gardenerBrowser, 2030, 30);
            String original = item(week30, spinach, "IN_SEASON", 3, crate);

            JsonNode week31 = json.readTree(gardenerBrowser.post(PLANS, weekJson(2030, 31)).body());

            assertThat(week31.get("closed").asBoolean()).isFalse();
            String copy = week31.get("items").get(0).get("id").asString();
            assertThat(copy).isNotEqualTo(original);
            assertThat(itemsOf(get(gardenerBrowser, PLANS + "/" + week30))).containsExactly(
                    spinach + " IN_SEASON 3 " + crate);
        }

        @Test
        void copiesAcrossTheNewYear() throws Exception {
            // 2032 has 53 ISO weeks, so week 1 of 2033 follows week 53 of 2032.
            String week53 = create(gardenerBrowser, 2032, 53);
            item(week53, spinach, "LAST_TIME", 1, crate);

            JsonNode week1 = json.readTree(gardenerBrowser.post(PLANS, weekJson(2033, 1)).body());

            assertThat(itemsOf(week1)).containsExactly(spinach + " LAST_TIME 1 " + crate);
        }

        @Test
        void archivedCropsAreNotCopied() throws Exception {
            String week30 = create(gardenerBrowser, 2030, 30);
            item(week30, spinach, "IN_SEASON", 3, crate);
            item(week30, kale, "FINISHED", null, null);
            assertThat(adminBrowser.post("/api/v1/crops/" + kale + "/archive", "").statusCode()).isEqualTo(200);

            JsonNode week31 = json.readTree(gardenerBrowser.post(PLANS, weekJson(2030, 31)).body());

            assertThat(itemsOf(week31)).containsExactly(spinach + " IN_SEASON 3 " + crate);
        }

        @Test
        void weekOverviewSaysWhetherANewPlanWouldBeACopy() throws Exception {
            create(gardenerBrowser, 2030, 30);

            assertThat(get(gardenerBrowser, week(2030, 31)).get("previousWeekHasPlan").asBoolean()).isTrue();
            assertThat(get(gardenerBrowser, week(2030, 33)).get("previousWeekHasPlan").asBoolean()).isFalse();
        }
    }

    /** AC2: without a plan last week, the new plan starts empty. */
    @Nested
    class NoPlanLastWeek {

        @Test
        void startsEmptyWithoutAPlanLastWeek() throws Exception {
            String week28 = create(gardenerBrowser, 2030, 28);
            item(week28, spinach, "IN_SEASON", 3, crate);

            HttpResponse<String> created = gardenerBrowser.post(PLANS, weekJson(2030, 30));

            assertThat(created.statusCode()).isEqualTo(201);
            JsonNode plan = json.readTree(created.body());
            assertThat(plan.get("isoYear").asInt()).isEqualTo(2030);
            assertThat(plan.get("isoWeek").asInt()).isEqualTo(30);
            assertThat(plan.get("items")).isEmpty();
        }
    }

    /** AC3: a past week is read-only. */
    @Nested
    class ClosedWeek {

        @Test
        void creatingAPlanForAClosedWeekIsRejected() throws Exception {
            HttpResponse<String> response = gardenerBrowser.post(PLANS, weekJson(2020, 30));

            assertThat(response.statusCode()).isEqualTo(409);
            assertThat(json.readTree(response.body()).get("detail").asString())
                    .isEqualTo(HarvestPlanService.WEEK_CLOSED);
        }

        @Test
        void pastWeekIsClosedAndItsPlanCanBeRead() throws Exception {
            String week30 = plannedIn2020(30);
            item(week30, spinach, "IN_SEASON", 3, crate);

            JsonNode overview = get(gardenerBrowser, week(2020, 30));

            assertThat(overview.get("closed").asBoolean()).isTrue();
            assertThat(overview.get("plan").get("closed").asBoolean()).isTrue();
            assertThat(itemsOf(overview.get("plan"))).containsExactly(spinach + " IN_SEASON 3 " + crate);
        }

        @Test
        void futureWeekIsOpen() throws Exception {
            assertThat(get(gardenerBrowser, week(2030, 30)).get("closed").asBoolean()).isFalse();
        }
    }

    /** AC4: roles and organisation scope (US-AU-04). */
    @Nested
    class Roles {

        @Test
        void kitchenCannotCreateAPlan() throws Exception {
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(kitchen.post(PLANS, weekJson(2030, 30)).statusCode()).isEqualTo(403);
            assertThat(get(gardenerBrowser, PLANS)).isEmpty();
        }

        @Test
        void adminWithoutGardenerCannotCreateAPlan() throws Exception {
            assertThat(adminBrowser.post(PLANS, weekJson(2030, 30)).statusCode()).isEqualTo(403);
        }

        @Test
        void gardenerWhoIsAlsoAdminCanCreateAPlan() throws Exception {
            BrowserSession gardenerAdmin = loggedIn(colleague(Role.GARDENER, Role.ADMIN));

            assertThat(gardenerAdmin.post(PLANS, weekJson(2030, 30)).statusCode()).isEqualTo(201);
        }

        @Test
        void gardenerAndAdminCanReadPlans() throws Exception {
            String plan = create(gardenerBrowser, 2030, 30);
            for (Role role : List.of(Role.GARDENER, Role.ADMIN)) {
                BrowserSession browser = loggedIn(colleague(role));
                assertThat(browser.get(PLANS).statusCode()).as(role.name()).isEqualTo(200);
                assertThat(browser.get(PLANS + "/" + plan).statusCode()).as(role.name()).isEqualTo(200);
                assertThat(browser.get(week(2030, 30)).statusCode()).as(role.name()).isEqualTo(200);
            }
        }

        /** US-AU-04: a kitchen sees what it can order on the order page (US-BE-01). */
        @Test
        void kitchenCannotReadPlans() throws Exception {
            String plan = create(gardenerBrowser, 2030, 30);
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(kitchen.get(PLANS).statusCode()).isEqualTo(403);
            assertThat(kitchen.get(PLANS + "/" + plan).statusCode()).isEqualTo(403);
            assertThat(kitchen.get(week(2030, 30)).statusCode()).isEqualTo(403);
        }

        @Test
        void anonymousUserCannotReadPlans() throws Exception {
            assertThat(new BrowserSession(port).get(PLANS).statusCode()).isEqualTo(401);
        }

        @Test
        void createWithoutCsrfTokenIsRejected() throws Exception {
            assertThat(gardenerBrowser.postWithCsrfHeader(PLANS, weekJson(2030, 30), null).statusCode())
                    .isEqualTo(403);
        }
    }

    @Nested
    class OrganisationScope {

        @Test
        void planInAnotherOrganisationIsNotListedAndAnswers404() throws Exception {
            BrowserSession otherGardener = loggedIn(testUsers.create("Other Gardener", Role.GARDENER));
            String theirs = create(otherGardener, 2030, 30);
            String ours = create(gardenerBrowser, 2030, 31);

            assertThat(ids(get(gardenerBrowser, PLANS))).containsExactly(ours);
            assertThat(gardenerBrowser.get(PLANS + "/" + theirs).statusCode()).isEqualTo(404);
            assertThat(get(gardenerBrowser, week(2030, 30)).has("plan")).isFalse();
            assertThat(ids(get(otherGardener, PLANS))).containsExactly(theirs);
        }

        @Test
        void anotherOrganisationsPlanLastWeekIsNotCopied() throws Exception {
            BrowserSession otherGardener = loggedIn(testUsers.create("Other Gardener", Role.GARDENER));
            create(otherGardener, 2030, 30);

            assertThat(get(gardenerBrowser, week(2030, 31)).get("previousWeekHasPlan").asBoolean()).isFalse();
        }

        @Test
        void sameWeekCanBePlannedInEachOrganisation() throws Exception {
            create(loggedIn(testUsers.create("Other Gardener", Role.GARDENER)), 2030, 30);

            assertThat(gardenerBrowser.post(PLANS, weekJson(2030, 30)).statusCode()).isEqualTo(201);
        }

        @Test
        void unknownPlanIsNotFound() throws Exception {
            assertThat(gardenerBrowser.get(PLANS + "/" + UUID.randomUUID()).statusCode()).isEqualTo(404);
        }
    }

    /** AC5: a week that has a plan cannot get another one. */
    @Nested
    class OnePlanPerWeek {

        @Test
        void secondPlanForTheSameWeekAnswers409() throws Exception {
            create(gardenerBrowser, 2030, 30);

            HttpResponse<String> response = gardenerBrowser.post(PLANS, weekJson(2030, 30));

            assertThat(response.statusCode()).isEqualTo(409);
            assertThat(json.readTree(response.body()).get("detail").asString())
                    .isEqualTo(HarvestPlanService.WEEK_HAS_PLAN);
        }

        @Test
        void weekWithoutAPlanHasNoPlanInItsOverview() throws Exception {
            JsonNode overview = get(gardenerBrowser, week(2030, 30));

            assertThat(overview.has("plan")).isFalse();
            assertThat(overview.get("isoWeek").asInt()).isEqualTo(30);
        }

        @Test
        void weekThatDoesNotExistIsRejected() throws Exception {
            assertThat(gardenerBrowser.post(PLANS, weekJson(2031, 53)).statusCode()).isEqualTo(400);
            assertThat(gardenerBrowser.get(week(2031, 53)).statusCode()).isEqualTo(400);
            assertThat(gardenerBrowser.post(PLANS, "{\"isoYear\":2030}").statusCode()).isEqualTo(400);
        }
    }

    /** Plans and items marked deleted stay in the database but count nowhere (data-model.md, Retention). */
    @Nested
    class SoftDeleted {

        @Test
        void deletedItemIsNotCopiedAndNotShown() throws Exception {
            String week30 = create(gardenerBrowser, 2030, 30);
            item(week30, spinach, "IN_SEASON", 3, crate);
            markDeleted("harvest_plan_item", item(week30, kale, "IN_SEASON", 2, crate));

            JsonNode week31 = json.readTree(gardenerBrowser.post(PLANS, weekJson(2030, 31)).body());

            assertThat(itemsOf(get(gardenerBrowser, PLANS + "/" + week30))).containsExactly(
                    spinach + " IN_SEASON 3 " + crate);
            assertThat(itemsOf(week31)).containsExactly(spinach + " IN_SEASON 3 " + crate);
        }

        @Test
        void deletedPlanIsNotShownNotCopiedAndItsWeekCanBePlannedAgain() throws Exception {
            String week30 = create(gardenerBrowser, 2030, 30);
            item(week30, spinach, "IN_SEASON", 3, crate);
            markDeleted("harvest_plan", week30);

            assertThat(get(gardenerBrowser, PLANS)).isEmpty();
            assertThat(gardenerBrowser.get(PLANS + "/" + week30).statusCode()).isEqualTo(404);
            assertThat(get(gardenerBrowser, week(2030, 30)).has("plan")).isFalse();
            assertThat(get(gardenerBrowser, week(2030, 31)).get("previousWeekHasPlan").asBoolean()).isFalse();
            JsonNode week31 = json.readTree(gardenerBrowser.post(PLANS, weekJson(2030, 31)).body());
            assertThat(week31.get("items")).isEmpty();
            assertThat(gardenerBrowser.post(PLANS, weekJson(2030, 30)).statusCode()).isEqualTo(201);
        }
    }

    private String create(BrowserSession browser, int year, int week) throws Exception {
        return idOf(browser.post(PLANS, weekJson(year, week)));
    }

    /** A plan for a closed week, which the API would refuse to create. */
    private String plannedIn2020(int week) {
        return jdbc.sql("INSERT INTO harvest_plan (organisation_id, iso_year, iso_week) VALUES (?, 2020, ?) RETURNING id")
                .params(gardener.getOrganisationId(), week)
                .query(UUID.class)
                .single()
                .toString();
    }

    private String item(String planId, String cropId, String status, Integer count, String containerId) {
        return jdbc.sql("""
                        INSERT INTO harvest_plan_item
                            (organisation_id, harvest_plan_id, crop_id, status, container_count, container_id)
                        VALUES (?, ?, ?, ?, ?, ?) RETURNING id
                        """)
                .params(
                        gardener.getOrganisationId(),
                        UUID.fromString(planId),
                        UUID.fromString(cropId),
                        status,
                        count,
                        containerId == null ? null : UUID.fromString(containerId))
                .query(UUID.class)
                .single()
                .toString();
    }

    private void markDeleted(String table, String id) {
        jdbc.sql("UPDATE " + table + " SET deleted_at = now(), deleted_by = ? WHERE id = ?")
                .params(gardener.getId(), UUID.fromString(id))
                .update();
    }

    /** "cropId STATUS count containerId" per item, so a whole item is compared at once. */
    private static List<String> itemsOf(JsonNode plan) {
        List<String> items = new ArrayList<>();
        for (JsonNode item : plan.get("items")) {
            items.add(item.get("cropId").asString() + " " + item.get("status").asString() + " "
                    + (item.has("containerCount") ? item.get("containerCount").asInt() : null) + " "
                    + (item.has("containerId") ? item.get("containerId").asString() : null));
        }
        return items;
    }

    private static List<String> ids(JsonNode list) {
        return StreamSupport.stream(list.spliterator(), false)
                .map(node -> node.get("id").asString())
                .toList();
    }

    private static String week(int year, int week) {
        return PLANS + "/weeks/" + year + "/" + week;
    }

    private static String weekJson(int year, int week) {
        return "{\"isoYear\":" + year + ",\"isoWeek\":" + week + "}";
    }

    private String crop(BrowserSession browser, String categoryId, String name) throws Exception {
        return idOf(browser.post(
                "/api/v1/crops", "{\"name\":\"" + name + "\",\"categoryId\":\"" + categoryId + "\"}"));
    }

    private JsonNode get(BrowserSession browser, String path) throws Exception {
        HttpResponse<String> response = browser.get(path);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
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
