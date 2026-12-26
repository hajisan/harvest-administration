package dk.harvestadmin.harvestplans;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.net.http.HttpResponse;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-HL-02 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app: a crop's status, quantity and note on the week's plan, and
 * adding and removing crops. Roles and organisation scope follow US-AU-04.
 *
 * <p>Open weeks are in 2030, closed weeks in 2020, so the tests do not depend on today's date.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class HarvestPlanItemIntegrationTests {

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
    private String category;
    private String crate;
    private String halfCrate;
    private String tub;
    private String spinach;
    private String kale;
    private String plan;

    @BeforeEach
    void logInAsGardenerWithAPlanForWeek30() throws Exception {
        AppUser admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardener = testUsers.createIn(admin.getOrganisationId(), "Test Gardener", Role.GARDENER);
        gardenerBrowser = loggedIn(gardener);
        category = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        crate = container("Crate");
        halfCrate = container("Half crate");
        tub = container("Tub");
        spinach = crop(category, "Spinach", crate, halfCrate);
        kale = crop(category, "Kale", crate);
        plan = idOf(gardenerBrowser.post(PLANS, "{\"isoYear\":2030,\"isoWeek\":30}"));
    }

    /** AC1: every status is saved. */
    @Nested
    class Status {

        @ParameterizedTest
        @EnumSource(HarvestPlanItemStatus.class)
        void setsEachStatusAndReadsItBack(HarvestPlanItemStatus status) throws Exception {
            String item = add(spinach, "NEW", 2, crate);

            HttpResponse<String> changed = gardenerBrowser.patch(item(item), itemJson(status.name(), 2, crate, null));

            assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
            assertThat(json.readTree(changed.body()).get("status").asString()).isEqualTo(status.name());
            assertThat(onlyItem().get("status").asString()).isEqualTo(status.name());
        }

        /** AC2: a finished crop stays on the week's plan. */
        @Test
        void finishedItemStaysOnThePlan() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);

            gardenerBrowser.patch(item(item), "{\"status\":\"FINISHED\"}");

            JsonNode only = onlyItem();
            assertThat(only.get("id").asString()).isEqualTo(item);
            assertThat(only.get("status").asString()).isEqualTo("FINISHED");
            assertThat(only.get("containerCount").asInt()).isEqualTo(2);
            assertThat(only.get("containerId").asString()).isEqualTo(crate);
        }

        @Test
        void aStatusAloneLeavesTheQuantityAndTheNote() throws Exception {
            String item = idOf(gardenerBrowser.post(items(), addJson(spinach, "IN_SEASON", 2, crate, "Small leaves")));

            assertThat(gardenerBrowser.patch(item(item), "{\"status\":\"PAUSE\"}").statusCode()).isEqualTo(200);

            JsonNode only = onlyItem();
            assertThat(only.get("status").asString()).isEqualTo("PAUSE");
            assertThat(only.get("containerCount").asInt()).isEqualTo(2);
            assertThat(only.get("containerId").asString()).isEqualTo(crate);
            assertThat(only.get("note").asString()).isEqualTo("Small leaves");
        }
    }

    /** AC4: the quantity is number × container, in one of the crop's containers. */
    @Nested
    class Quantity {

        @Test
        void setsNumberAndContainer() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);

            gardenerBrowser.patch(item(item), itemJson("IN_SEASON", 5, halfCrate, null));

            JsonNode only = onlyItem();
            assertThat(only.get("containerCount").asInt()).isEqualTo(5);
            assertThat(only.get("containerId").asString()).isEqualTo(halfCrate);
        }

        @Test
        void containerNotLinkedToTheCropIsRejected() throws Exception {
            String item = add(kale, "IN_SEASON", 2, crate);

            HttpResponse<String> changed = gardenerBrowser.patch(item(item), itemJson("IN_SEASON", 2, halfCrate, null));
            HttpResponse<String> added = gardenerBrowser.post(items(), addJson(spinach, "NEW", 1, tub, null));

            assertThat(changed.statusCode()).isEqualTo(400);
            assertThat(json.readTree(changed.body()).get("detail").asString())
                    .isEqualTo(HarvestPlanItem.CONTAINER_NOT_FOR_CROP);
            assertThat(added.statusCode()).isEqualTo(400);
            assertThat(onlyItem().get("containerId").asString()).isEqualTo(crate);
        }

        @Test
        void containerFromAnotherOrganisationIsRejected() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String theirs = idOf(otherAdmin.post(
                    "/api/v1/containers", "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":900}"));
            String item = add(spinach, "IN_SEASON", 2, crate);

            assertThat(gardenerBrowser.patch(item(item), itemJson("IN_SEASON", 2, theirs, null)).statusCode())
                    .isEqualTo(400);
        }

        @Test
        void aNumberWithoutAContainerIsRejected() throws Exception {
            String item = add(spinach, "NEW", 2, crate);

            assertThat(gardenerBrowser.patch(item(item), "{\"containerCount\":2}").statusCode()).isEqualTo(400);
        }

        @Test
        void aContainerWithoutANumberIsRejected() throws Exception {
            String item = add(spinach, "NEW", 2, crate);

            assertThat(gardenerBrowser.patch(item(item), "{\"containerId\":\"" + halfCrate + "\"}").statusCode())
                    .isEqualTo(400);
            assertThat(onlyItem().get("containerId").asString()).isEqualTo(crate);
        }

        @Test
        void aQuantityAloneLeavesTheStatusAndTheNote() throws Exception {
            String item = idOf(gardenerBrowser.post(items(), addJson(spinach, "PAUSE", 2, crate, "Small leaves")));

            assertThat(gardenerBrowser.patch(item(item), quantityJson(5, halfCrate)).statusCode()).isEqualTo(200);

            JsonNode only = onlyItem();
            assertThat(only.get("containerCount").asInt()).isEqualTo(5);
            assertThat(only.get("containerId").asString()).isEqualTo(halfCrate);
            assertThat(only.get("status").asString()).isEqualTo("PAUSE");
            assertThat(only.get("note").asString()).isEqualTo("Small leaves");
        }

        /** The rule about containers is only for a quantity that is sent, and the current one may stay. */
        @Test
        void anUnlinkedContainerStopsNeitherAStatusNorANewNumber() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);
            unlinkCrateFromSpinach();

            assertThat(gardenerBrowser.patch(item(item), "{\"status\":\"LAST_TIME\"}").statusCode()).isEqualTo(200);
            assertThat(gardenerBrowser.patch(item(item), quantityJson(3, crate)).statusCode()).isEqualTo(200);

            JsonNode only = onlyItem();
            assertThat(only.get("status").asString()).isEqualTo("LAST_TIME");
            assertThat(only.get("containerCount").asInt()).isEqualTo(3);
            assertThat(only.get("containerId").asString()).isEqualTo(crate);
        }

        @Test
        void quantityNeedsBothNumberAndContainer() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);

            assertThat(gardenerBrowser.patch(item(item), itemJson("IN_SEASON", 2, null, null)).statusCode())
                    .isEqualTo(400);
            assertThat(gardenerBrowser.patch(item(item), itemJson("IN_SEASON", 0, crate, null)).statusCode())
                    .isEqualTo(400);
        }
    }

    /** AC6: a note to the kitchens. Showing it on the order page comes with US-BE-01. */
    @Nested
    class Note {

        @Test
        void noteIsSavedAndTheKitchenReadsItOnTheOrderPage() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);

            gardenerBrowser.patch(item(item), itemJson("IN_SEASON", 2, crate, "Small leaves this week"));

            JsonNode ordered = get(kitchenWithACustomer(), "/api/v1/orders/weeks/2030/30").get("crops").get(0);
            assertThat(ordered.get("note").asString()).isEqualTo("Small leaves this week");
        }

        @Test
        void emptyNoteRemovesTheNote() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);
            gardenerBrowser.patch(item(item), itemJson("IN_SEASON", 2, crate, "Small leaves"));

            gardenerBrowser.patch(item(item), itemJson("IN_SEASON", 2, crate, ""));

            assertThat(onlyItem().has("note")).isFalse();
        }

        @Test
        void anEmptyNoteAloneRemovesOnlyTheNote() throws Exception {
            String item = idOf(gardenerBrowser.post(items(), addJson(spinach, "IN_SEASON", 2, crate, "Small leaves")));

            assertThat(gardenerBrowser.patch(item(item), "{\"note\":\"\"}").statusCode()).isEqualTo(200);

            JsonNode only = onlyItem();
            assertThat(only.has("note")).isFalse();
            assertThat(only.get("status").asString()).isEqualTo("IN_SEASON");
            assertThat(only.get("containerCount").asInt()).isEqualTo(2);
        }

        @Test
        void tooLongNoteIsRejected() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);

            assertThat(gardenerBrowser.patch(item(item), itemJson("IN_SEASON", 2, crate, "a".repeat(501))).statusCode())
                    .isEqualTo(400);
        }
    }

    /**
     * #175: two gardeners have the crop open, and the first one's screen is not read again after the
     * second one's change. Both changes are there afterwards, because only what was changed is sent.
     */
    @Nested
    class TwoGardenersWithTheSameCropOpen {

        private BrowserSession colleagueBrowser;
        private String item;

        @BeforeEach
        void bothHaveSpinachOpen() throws Exception {
            colleagueBrowser = loggedIn(colleague(Role.GARDENER));
            item = add(spinach, "IN_SEASON", 3, crate);
        }

        @Test
        void aQuantityFromAnOldScreenKeepsTheOthersStatus() throws Exception {
            save(colleagueBrowser, "{\"status\":\"PAUSE\"}");

            save(gardenerBrowser, quantityJson(4, crate));

            assertItem("PAUSE", 4, null);
        }

        @Test
        void aNoteFromAnOldScreenKeepsTheOthersStatus() throws Exception {
            save(colleagueBrowser, "{\"status\":\"PAUSE\"}");

            save(gardenerBrowser, "{\"note\":\"Small leaves\"}");

            assertItem("PAUSE", 3, "Small leaves");
        }

        @Test
        void aStatusFromAnOldScreenKeepsTheOthersQuantity() throws Exception {
            save(colleagueBrowser, quantityJson(4, crate));

            save(gardenerBrowser, "{\"status\":\"PAUSE\"}");

            assertItem("PAUSE", 4, null);
        }

        private void save(BrowserSession browser, String change) throws Exception {
            HttpResponse<String> saved = browser.patch(item(item), change);
            assertThat(saved.statusCode()).as(saved.body()).isEqualTo(200);
        }

        private void assertItem(String status, int count, String note) throws Exception {
            JsonNode only = onlyItem();
            assertThat(only.get("status").asString()).isEqualTo(status);
            assertThat(only.get("containerCount").asInt()).isEqualTo(count);
            assertThat(only.get("containerId").asString()).isEqualTo(crate);
            assertThat(only.has("note") ? only.get("note").asString() : null).isEqualTo(note);
        }
    }

    /** A request that changes nothing is a mistake in the caller, also when every field is null. */
    @Nested
    class NothingSent {

        @ParameterizedTest
        @ValueSource(strings = {
            "{}",
            "{\"status\":null,\"containerCount\":null,\"containerId\":null,\"note\":null}"
        })
        void anEmptyChangeIsRejected(String body) throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);

            HttpResponse<String> changed = gardenerBrowser.patch(item(item), body);

            assertThat(changed.statusCode()).isEqualTo(400);
            assertThat(json.readTree(changed.body()).get("detail").asString())
                    .isEqualTo(SingleItemChange.NOTHING_CHANGED);
        }
    }

    /** AC7: adding and removing crops. */
    @Nested
    class AddAndRemove {

        @Test
        void addsACropWithStatusAndQuantity() throws Exception {
            HttpResponse<String> added = gardenerBrowser.post(items(), addJson(spinach, "NEW", 3, halfCrate, "First week"));

            assertThat(added.statusCode()).as(added.body()).isEqualTo(201);
            JsonNode only = onlyItem();
            assertThat(only.get("id").asString()).isEqualTo(json.readTree(added.body()).get("id").asString());
            assertThat(only.get("cropId").asString()).isEqualTo(spinach);
            assertThat(only.get("status").asString()).isEqualTo("NEW");
            assertThat(only.get("containerCount").asInt()).isEqualTo(3);
            assertThat(only.get("containerId").asString()).isEqualTo(halfCrate);
            assertThat(only.get("note").asString()).isEqualTo("First week");
        }

        @Test
        void archivedCropCannotBeAdded() throws Exception {
            assertThat(adminBrowser.post("/api/v1/crops/" + kale + "/archive", "").statusCode()).isEqualTo(200);

            HttpResponse<String> added = gardenerBrowser.post(items(), addJson(kale, "NEW", null, null, null));

            assertThat(added.statusCode()).isEqualTo(409);
            assertThat(json.readTree(added.body()).get("detail").asString())
                    .isEqualTo(HarvestPlanService.CROP_ARCHIVED);
        }

        @Test
        void cropAlreadyOnThePlanIsRejected() throws Exception {
            add(spinach, "NEW", 2, crate);

            HttpResponse<String> again = gardenerBrowser.post(items(), addJson(spinach, "PAUSE", null, null, null));

            assertThat(again.statusCode()).isEqualTo(409);
            assertThat(json.readTree(again.body()).get("detail").asString())
                    .isEqualTo(HarvestPlanService.CROP_ON_PLAN);
        }

        @Test
        void removedItemIsMarkedDeletedWithWhoAndWhen() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);

            HttpResponse<String> removed = gardenerBrowser.delete(item(item));

            assertThat(removed.statusCode()).isEqualTo(204);
            assertThat(get(gardenerBrowser, PLANS + "/" + plan).get("items")).isEmpty();
            var row = jdbc.sql("SELECT deleted_by, deleted_at IS NOT NULL AS deleted FROM harvest_plan_item WHERE id = ?")
                    .param(UUID.fromString(item))
                    .query((rs, n) -> rs.getObject("deleted_by", UUID.class) + " " + rs.getBoolean("deleted"))
                    .single();
            assertThat(row).isEqualTo(gardener.getId() + " true");
        }

        @Test
        void removedCropCanBeAddedAgain() throws Exception {
            String first = add(spinach, "IN_SEASON", 2, crate);
            gardenerBrowser.delete(item(first));

            String second = add(spinach, "LAST_TIME", 1, crate);

            assertThat(second).isNotEqualTo(first);
            assertThat(onlyItem().get("status").asString()).isEqualTo("LAST_TIME");
            assertThat(gardenerBrowser.patch(item(first), itemJson("PAUSE", null, null, null)).statusCode())
                    .isEqualTo(404);
        }

        @Test
        void changeWhileAnotherGardenerRemovesTheItemDoesNotBringItBack() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);

            // Another gardener removes the item and holds the row until the change has started.
            HttpResponse<String> changed = transaction.execute(status -> {
                jdbc.sql("UPDATE harvest_plan_item SET deleted_at = now(), deleted_by = ? WHERE id = ?")
                        .params(gardener.getId(), UUID.fromString(item))
                        .update();
                CompletableFuture<HttpResponse<String>> change = CompletableFuture.supplyAsync(() -> {
                    try {
                        return gardenerBrowser.patch(item(item), itemJson("PAUSE", null, null, null));
                    } catch (Exception e) {
                        throw new IllegalStateException(e);
                    }
                });
                try {
                    Thread.sleep(300);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                return change;
            }).join();

            assertThat(changed.statusCode()).isEqualTo(404);
            assertThat(get(gardenerBrowser, PLANS + "/" + plan).get("items")).isEmpty();
            assertThat(jdbc.sql("SELECT deleted_by FROM harvest_plan_item WHERE id = ?")
                            .param(UUID.fromString(item))
                            .query(UUID.class)
                            .single())
                    .isEqualTo(gardener.getId());
        }

        @Test
        void removedItemIsNotCopiedToTheNextWeek() throws Exception {
            add(spinach, "IN_SEASON", 2, crate);
            gardenerBrowser.delete(item(add(kale, "IN_SEASON", 1, crate)));

            JsonNode week31 = json.readTree(
                    gardenerBrowser.post(PLANS, "{\"isoYear\":2030,\"isoWeek\":31}").body());

            assertThat(week31.get("items")).hasSize(1);
            assertThat(week31.get("items").get(0).get("cropId").asString()).isEqualTo(spinach);
        }
    }

    /** AC8: a closed week cannot be changed. */
    @Nested
    class ClosedWeek {

        @Test
        void addChangeAndRemoveAnswer409() throws Exception {
            String closedPlan = plannedIn2020();
            String item = itemIn(closedPlan, spinach);
            String closedItem = PLANS + "/" + closedPlan + "/items/" + item;

            HttpResponse<String> added =
                    gardenerBrowser.post(PLANS + "/" + closedPlan + "/items", addJson(kale, "NEW", 1, crate, null));
            HttpResponse<String> changed = gardenerBrowser.patch(closedItem, itemJson("PAUSE", null, null, null));
            HttpResponse<String> removed = gardenerBrowser.delete(closedItem);

            assertThat(added.statusCode()).isEqualTo(409);
            assertThat(changed.statusCode()).isEqualTo(409);
            assertThat(removed.statusCode()).isEqualTo(409);
            assertThat(json.readTree(changed.body()).get("detail").asString())
                    .isEqualTo(HarvestPlanService.WEEK_CLOSED);
            JsonNode items = get(gardenerBrowser, PLANS + "/" + closedPlan).get("items");
            assertThat(items).hasSize(1);
            assertThat(items.get(0).get("status").asString()).isEqualTo("IN_SEASON");
        }
    }

    /** AC5 and AC7: only gardeners change the plan's crops (US-AU-04). */
    @Nested
    class Roles {

        @Test
        void kitchenCannotChangeAnItem() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(kitchen.patch(item(item), itemJson("PAUSE", null, null, null)).statusCode()).isEqualTo(403);
            assertThat(kitchen.patch(item(item), itemJson("IN_SEASON", 9, crate, null)).statusCode()).isEqualTo(403);
            assertThat(kitchen.patch(item(item), itemJson("IN_SEASON", 2, crate, "Note")).statusCode()).isEqualTo(403);
            JsonNode only = onlyItem();
            assertThat(only.get("status").asString()).isEqualTo("IN_SEASON");
            assertThat(only.get("containerCount").asInt()).isEqualTo(2);
            assertThat(only.has("note")).isFalse();
        }

        @Test
        void kitchenCannotAddOrRemoveCrops() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(kitchen.post(items(), addJson(kale, "NEW", 1, crate, null)).statusCode()).isEqualTo(403);
            assertThat(kitchen.delete(item(item)).statusCode()).isEqualTo(403);
            assertThat(get(gardenerBrowser, PLANS + "/" + plan).get("items")).hasSize(1);
        }

        @Test
        void adminWithoutGardenerCannotChangeAddOrRemove() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);

            assertThat(adminBrowser.patch(item(item), itemJson("PAUSE", null, null, null)).statusCode()).isEqualTo(403);
            assertThat(adminBrowser.post(items(), addJson(kale, "NEW", 1, crate, null)).statusCode()).isEqualTo(403);
            assertThat(adminBrowser.delete(item(item)).statusCode()).isEqualTo(403);
        }

        @Test
        void gardenerWhoIsAlsoAdminCanChangeTheCrops() throws Exception {
            BrowserSession gardenerAdmin = loggedIn(colleague(Role.GARDENER, Role.ADMIN));
            String item = idOf(gardenerAdmin.post(items(), addJson(spinach, "NEW", 1, crate, null)));

            assertThat(gardenerAdmin.patch(item(item), itemJson("PAUSE", null, null, null)).statusCode()).isEqualTo(200);
            assertThat(gardenerAdmin.delete(item(item)).statusCode()).isEqualTo(204);
        }

        @Test
        void changeWithoutCsrfTokenIsRejected() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);

            assertThat(gardenerBrowser.patchWithCsrfHeader(item(item), itemJson("PAUSE", null, null, null), null)
                            .statusCode())
                    .isEqualTo(403);
            assertThat(gardenerBrowser.postWithCsrfHeader(items(), addJson(kale, "NEW", 1, crate, null), null)
                            .statusCode())
                    .isEqualTo(403);
        }
    }

    /** AC5 and AC7: another organisation's plans, items and crops answer 404 (US-AU-04). */
    @Nested
    class OrganisationScope {

        private BrowserSession otherGardener;
        private String theirPlan;
        private String theirItem;
        private String theirCrop;
        private String theirCrate;

        @BeforeEach
        void anotherOrganisationWithAPlan() throws Exception {
            AppUser otherAdminUser = testUsers.create("Other Admin", Role.ADMIN);
            BrowserSession otherAdmin = loggedIn(otherAdminUser);
            otherGardener = loggedIn(
                    testUsers.createIn(otherAdminUser.getOrganisationId(), "Other Gardener", Role.GARDENER));
            String category = idOf(otherAdmin.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
            theirCrate = idOf(otherAdmin.post(
                    "/api/v1/containers", "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":900}"));
            theirCrop = idOf(otherAdmin.post(
                    "/api/v1/crops",
                    "{\"name\":\"Spinach\",\"categoryId\":\"" + category + "\",\"containerIds\":[\"" + theirCrate + "\"]}"));
            theirPlan = idOf(otherGardener.post(PLANS, "{\"isoYear\":2030,\"isoWeek\":30}"));
            theirItem = idOf(otherGardener.post(
                    PLANS + "/" + theirPlan + "/items", addJson(theirCrop, "IN_SEASON", 2, theirCrate, null)));
        }

        @Test
        void changingAnItemByIdInAnotherOrganisationAnswers404() throws Exception {
            String theirs = PLANS + "/" + theirPlan + "/items/" + theirItem;

            assertThat(gardenerBrowser.patch(theirs, itemJson("PAUSE", null, null, null)).statusCode()).isEqualTo(404);
            assertThat(gardenerBrowser.delete(theirs).statusCode()).isEqualTo(404);
            // Their item through our plan id is not found either.
            assertThat(gardenerBrowser.patch(item(theirItem), itemJson("PAUSE", null, null, null)).statusCode())
                    .isEqualTo(404);
            assertThat(gardenerBrowser.delete(item(theirItem)).statusCode()).isEqualTo(404);
            assertThat(get(otherGardener, PLANS + "/" + theirPlan).get("items").get(0).get("status").asString())
                    .isEqualTo("IN_SEASON");
        }

        @Test
        void addingToAPlanOrACropInAnotherOrganisationAnswers404() throws Exception {
            assertThat(gardenerBrowser.post(PLANS + "/" + theirPlan + "/items", addJson(spinach, "NEW", 1, crate, null))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(gardenerBrowser.post(items(), addJson(theirCrop, "NEW", null, null, null)).statusCode())
                    .isEqualTo(404);
            assertThat(get(gardenerBrowser, PLANS + "/" + plan).get("items")).isEmpty();
        }

        /** The exception in US-AU-04: 400 as for any container that is not one of the crop's own. */
        @Test
        void addingACropWithAContainerInAnotherOrganisationIsRejected() throws Exception {
            String body = addJson(spinach, "IN_SEASON", 2, theirCrate, null);

            assertThat(gardenerBrowser.post(items(), body).statusCode()).isEqualTo(400);
            assertThat(gardenerBrowser.post(items() + "/batch", "{\"items\":[" + body + "]}").statusCode())
                    .isEqualTo(400);
            assertThat(get(gardenerBrowser, PLANS + "/" + plan).get("items")).isEmpty();
        }

        @Test
        void itemOfAnotherPlanInTheSameOrganisationAnswers404() throws Exception {
            String item = add(spinach, "IN_SEASON", 2, crate);
            String week31 = idOf(gardenerBrowser.post(PLANS, "{\"isoYear\":2030,\"isoWeek\":31}"));

            assertThat(gardenerBrowser.patch(PLANS + "/" + week31 + "/items/" + item, itemJson("PAUSE", null, null, null))
                            .statusCode())
                    .isEqualTo(404);
        }
    }

    private String add(String cropId, String status, Integer count, String containerId) throws Exception {
        return idOf(gardenerBrowser.post(items(), addJson(cropId, status, count, containerId, null)));
    }

    private JsonNode onlyItem() throws Exception {
        JsonNode items = get(gardenerBrowser, PLANS + "/" + plan).get("items");
        assertThat(items).hasSize(1);
        return items.get(0);
    }

    private String items() {
        return PLANS + "/" + plan + "/items";
    }

    private String item(String itemId) {
        return items() + "/" + itemId;
    }

    /** A plan for a closed week, which the API would refuse to create. */
    private String plannedIn2020() {
        return jdbc.sql("INSERT INTO harvest_plan (organisation_id, iso_year, iso_week) VALUES (?, 2020, 30) RETURNING id")
                .param(gardener.getOrganisationId())
                .query(UUID.class)
                .single()
                .toString();
    }

    private String itemIn(String planId, String cropId) {
        return jdbc.sql("""
                        INSERT INTO harvest_plan_item (organisation_id, harvest_plan_id, crop_id, status)
                        VALUES (?, ?, ?, 'IN_SEASON') RETURNING id
                        """)
                .params(gardener.getOrganisationId(), UUID.fromString(planId), UUID.fromString(cropId))
                .query(UUID.class)
                .single()
                .toString();
    }

    private static String itemJson(String status, Integer count, String containerId, String note) {
        return "{\"status\":\"" + status + "\""
                + (count == null ? "" : ",\"containerCount\":" + count)
                + (containerId == null ? "" : ",\"containerId\":\"" + containerId + "\"")
                + (note == null ? "" : ",\"note\":\"" + note + "\"")
                + "}";
    }

    private static String quantityJson(int count, String containerId) {
        return "{\"containerCount\":" + count + ",\"containerId\":\"" + containerId + "\"}";
    }

    private static String addJson(String cropId, String status, Integer count, String containerId, String note) {
        return "{\"cropId\":\"" + cropId + "\"," + itemJson(status, count, containerId, note).substring(1);
    }

    private String container(String name) throws Exception {
        return idOf(adminBrowser.post(
                "/api/v1/containers", "{\"name\":\"" + name + "\",\"icon\":\"CRATE\",\"tareGrams\":900}"));
    }

    private String crop(String categoryId, String name, String... containerIds) throws Exception {
        String containers = String.join("\",\"", containerIds);
        return idOf(adminBrowser.post(
                "/api/v1/crops",
                "{\"name\":\"" + name + "\",\"categoryId\":\"" + categoryId + "\",\"containerIds\":[\"" + containers
                        + "\"]}"));
    }

    private void unlinkCrateFromSpinach() throws Exception {
        HttpResponse<String> changed = adminBrowser.put(
                "/api/v1/crops/" + spinach,
                "{\"name\":\"Spinach\",\"categoryId\":\"" + category + "\",\"containerIds\":[\"" + halfCrate
                        + "\"]}");
        assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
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

    private BrowserSession kitchenWithACustomer() throws Exception {
        AppUser kitchen = colleague(Role.KITCHEN);
        String customer =
                idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant A\",\"invoiced\":true}"));
        assertThat(adminBrowser
                        .put("/api/v1/users/" + kitchen.getId() + "/customer", "{\"customerId\":\"" + customer + "\"}")
                        .statusCode())
                .isEqualTo(200);
        return loggedIn(kitchen);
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
