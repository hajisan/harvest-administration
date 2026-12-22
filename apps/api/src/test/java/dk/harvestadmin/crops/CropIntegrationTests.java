package dk.harvestadmin.crops;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import java.net.http.HttpResponse;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** US-MD-01 for crops. Roles and organisation scope follow US-AU-04. */
class CropIntegrationTests extends MasterDataApi {

    private String cabbages;
    private String brassicaceae;

    @BeforeEach
    void createCategoryAndPlantFamily() throws Exception {
        cabbages = category("Cabbages");
        brassicaceae = plantFamily("Brassicaceae");
    }

    /** AC1: a created crop can be chosen by every role that plans, orders or weighs. */
    @Nested
    class Create {

        @Test
        void adminCreatesKaleRedRussianAndEveryRoleCanChooseIt() throws Exception {
            HttpResponse<String> created = adminBrowser.post(CROPS, kaleJson("Kale", "Red Russian", "[]"));

            assertThat(created.statusCode()).isEqualTo(201);
            for (Role role : Role.values()) {
                JsonNode crops = list(loggedIn(colleague(role)), CROPS);
                assertThat(crops).as(role.name()).hasSize(1);
                JsonNode kale = crops.get(0);
                assertThat(kale.get("name").asString()).isEqualTo("Kale");
                assertThat(kale.get("variety").asString()).isEqualTo("Red Russian");
                assertThat(kale.get("categoryId").asString()).isEqualTo(cabbages);
                assertThat(kale.get("plantFamilyId").asString()).isEqualTo(brassicaceae);
                assertThat(kale.get("expectedFromWeek").asInt()).isEqualTo(30);
                assertThat(kale.get("expectedToWeek").asInt()).isEqualTo(48);
                assertThat(kale.get("archived").asBoolean()).isFalse();
            }
        }

        @Test
        void cropWithoutVarietyPlantFamilyWeeksAndContainersCanBeSaved() throws Exception {
            HttpResponse<String> created =
                    adminBrowser.post(CROPS, "{\"name\":\"Rhubarb\",\"categoryId\":\"" + cabbages + "\"}");

            assertThat(created.statusCode()).isEqualTo(201);
            JsonNode body = json.readTree(created.body());
            assertThat(body.has("variety")).isFalse();
            assertThat(body.has("plantFamilyId")).isFalse();
            assertThat(body.has("expectedFromWeek")).isFalse();
            assertThat(body.get("containerIds")).isEmpty();
        }

        @Test
        void listIsSortedByNameAndVariety() throws Exception {
            adminBrowser.post(CROPS, kaleJson("Kale", "Red Russian", "[]"));
            adminBrowser.post(CROPS, kaleJson("Beetroot", null, "[]"));
            adminBrowser.post(CROPS, kaleJson("kale", "Nero di Toscana", "[]"));

            JsonNode crops = list(adminBrowser, CROPS);
            assertThat(crops.findValuesAsString("name")).containsExactly("Beetroot", "kale", "Kale");
        }

        @Test
        void adminChangesEveryValue() throws Exception {
            String id = createKale("[]");
            String roots = category("Roots");

            HttpResponse<String> changed = adminBrowser.put(
                    path(id),
                    "{\"name\":\"Kohlrabi\",\"variety\":\"Azur Star\",\"categoryId\":\"" + roots
                            + "\",\"expectedFromWeek\":49,\"expectedToWeek\":12}");

            assertThat(changed.statusCode()).isEqualTo(200);
            JsonNode stored = list(adminBrowser, CROPS).get(0);
            assertThat(stored.get("name").asString()).isEqualTo("Kohlrabi");
            assertThat(stored.get("variety").asString()).isEqualTo("Azur Star");
            assertThat(stored.get("categoryId").asString()).isEqualTo(roots);
            assertThat(stored.has("plantFamilyId")).isFalse();
            assertThat(stored.get("expectedFromWeek").asInt()).isEqualTo(49);
            assertThat(stored.get("expectedToWeek").asInt()).isEqualTo(12);
        }
    }

    /** AC2: the same crop cannot exist twice in an organisation (name and variety, D7). */
    @Nested
    class UniqueName {

        @Test
        void duplicateNameAndVarietyIsRejected() throws Exception {
            createKale("[]");

            assertThat(adminBrowser.post(CROPS, kaleJson("KALE", " red russian ", "[]")).statusCode())
                    .isEqualTo(409);
            assertThat(list(adminBrowser, CROPS)).hasSize(1);
        }

        @Test
        void duplicateNameWithoutVarietyIsRejected() throws Exception {
            adminBrowser.post(CROPS, kaleJson("Rhubarb", null, "[]"));

            assertThat(adminBrowser.post(CROPS, kaleJson("rhubarb", "", "[]")).statusCode())
                    .isEqualTo(409);
        }

        @Test
        void sameNameWithAnotherVarietyIsAllowed() throws Exception {
            createKale("[]");

            assertThat(adminBrowser.post(CROPS, kaleJson("Kale", "Nero di Toscana", "[]")).statusCode())
                    .isEqualTo(201);
        }

        @Test
        void changeToAnotherCropsNameAndVarietyIsRejected() throws Exception {
            createKale("[]");
            String nero = create(adminBrowser, CROPS, kaleJson("Kale", "Nero di Toscana", "[]"));

            assertThat(adminBrowser.put(path(nero), kaleJson("Kale", "Red Russian", "[]")).statusCode())
                    .isEqualTo(409);
        }

        @Test
        void changeKeepingItsOwnNameIsAllowed() throws Exception {
            String id = createKale("[]");

            assertThat(adminBrowser.put(path(id), kaleJson("kale", "Red Russian", "[]")).statusCode())
                    .isEqualTo(200);
        }

        @Test
        void archivedCropKeepsItsName() throws Exception {
            String id = createKale("[]");
            adminBrowser.post(path(id) + "/archive", "");

            assertThat(adminBrowser.post(CROPS, kaleJson("Kale", "Red Russian", "[]")).statusCode())
                    .isEqualTo(409);
        }

        @Test
        void sameCropInAnotherOrganisationIsAllowed() throws Exception {
            BrowserSession other = otherOrganisationsAdmin();
            String othersCategory = create(other, CATEGORIES, nameJson("Cabbages"));
            create(other, CROPS, "{\"name\":\"Kale\",\"variety\":\"Red Russian\",\"categoryId\":\"" + othersCategory + "\"}");

            assertThat(adminBrowser.post(CROPS, kaleJson("Kale", "Red Russian", "[]")).statusCode())
                    .isEqualTo(201);
        }
    }

    /** AC3: a crop that is no longer grown is archived, hidden from choices and kept. */
    @Nested
    class Archive {

        @Test
        void archivedCropDisappearsFromChoicesAndIsKept() throws Exception {
            String crate = container("Crate", 1800);
            String id = createKale("[\"" + crate + "\"]");

            HttpResponse<String> archived = adminBrowser.post(path(id) + "/archive", "");

            assertThat(archived.statusCode()).isEqualTo(200);
            assertThat(list(loggedIn(colleague(Role.GARDENER)), CROPS)).isEmpty();
            assertThat(list(loggedIn(colleague(Role.KITCHEN)), CROPS)).isEmpty();
            JsonNode kept = list(adminBrowser, CROPS + "?includeArchived=true");
            assertThat(kept).hasSize(1);
            assertThat(kept.get(0).get("id").asString()).isEqualTo(id);
            assertThat(kept.get(0).get("archived").asBoolean()).isTrue();
            assertThat(kept.get(0).get("name").asString()).isEqualTo("Kale");
            assertThat(kept.get(0).get("containerIds").get(0).asString()).isEqualTo(crate);
        }

        @Test
        void archivedCropCanBeRestored() throws Exception {
            String id = createKale("[]");
            adminBrowser.post(path(id) + "/archive", "");

            assertThat(adminBrowser.post(path(id) + "/restore", "").statusCode()).isEqualTo(200);

            assertThat(list(adminBrowser, CROPS).findValuesAsString("id")).containsExactly(id);
        }

        @Test
        void archivedCropCanStillBeChanged() throws Exception {
            String id = createKale("[]");
            adminBrowser.post(path(id) + "/archive", "");

            assertThat(adminBrowser.put(path(id), kaleJson("Kale", "Red Russian old", "[]")).statusCode())
                    .isEqualTo(200);
            assertThat(list(adminBrowser, CROPS + "?includeArchived=true").get(0).get("archived").asBoolean())
                    .isTrue();
        }
    }

    /** AC5: only the linked containers can be chosen for a crop. */
    @Nested
    class Containers {

        @Test
        void cropLinkedToCrateAndHalfCrateOffersOnlyThose() throws Exception {
            String crate = container("Crate", 1800);
            String halfCrate = container("Half crate", 650);
            container("Bucket", 400);

            String id = createKale("[\"" + crate + "\",\"" + halfCrate + "\"]");

            JsonNode kale = list(loggedIn(colleague(Role.KITCHEN)), CROPS).get(0);
            assertThat(kale.get("id").asString()).isEqualTo(id);
            assertThat(kale.get("containerIds").valueStream().map(JsonNode::asString))
                    .containsExactlyInAnyOrder(crate, halfCrate);
        }

        @Test
        void changingTheContainersReplacesThem() throws Exception {
            String crate = container("Crate", 1800);
            String halfCrate = container("Half crate", 650);
            String id = createKale("[\"" + crate + "\"]");

            adminBrowser.put(path(id), kaleJson("Kale", "Red Russian", "[\"" + halfCrate + "\"]"));

            assertThat(list(adminBrowser, CROPS).get(0).get("containerIds").valueStream().map(JsonNode::asString))
                    .containsExactly(halfCrate);
        }

        @Test
        void containerFromOtherOrganisationIsRejected() throws Exception {
            String othersCrate = create(
                    otherOrganisationsAdmin(),
                    CONTAINERS,
                    "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":1800}");

            assertThat(adminBrowser.post(CROPS, kaleJson("Kale", null, "[\"" + othersCrate + "\"]")).statusCode())
                    .isEqualTo(404);
            assertThat(list(adminBrowser, CROPS + "?includeArchived=true")).isEmpty();
        }

        @Test
        void unknownContainerIsRejected() throws Exception {
            assertThat(adminBrowser.post(CROPS, kaleJson("Kale", null, "[\"" + UUID.randomUUID() + "\"]")).statusCode())
                    .isEqualTo(404);
        }
    }

    /** Values the crop must have, and the expected weeks in pairs (D8). */
    @Nested
    class Validation {

        @Test
        void missingNameIsRejected() throws Exception {
            assertThat(adminBrowser.post(CROPS, kaleJson(" ", null, "[]")).statusCode()).isEqualTo(400);
        }

        @Test
        void missingCategoryIsRejected() throws Exception {
            assertThat(adminBrowser.post(CROPS, "{\"name\":\"Kale\"}").statusCode()).isEqualTo(400);
        }

        @Test
        void onlyOneExpectedWeekIsRejected() throws Exception {
            String body = "{\"name\":\"Kale\",\"categoryId\":\"" + cabbages + "\",\"expectedFromWeek\":30}";

            assertThat(adminBrowser.post(CROPS, body).statusCode()).isEqualTo(400);
        }

        @Test
        void weekOutsideOneToFiftyThreeIsRejected() throws Exception {
            String body = "{\"name\":\"Kale\",\"categoryId\":\"" + cabbages
                    + "\",\"expectedFromWeek\":0,\"expectedToWeek\":54}";

            assertThat(adminBrowser.post(CROPS, body).statusCode()).isEqualTo(400);
        }

        @Test
        void missingContainerIdIsRejected() throws Exception {
            assertThat(adminBrowser.post(CROPS, kaleJson("Kale", null, "[null]")).statusCode())
                    .isEqualTo(400);
        }

        @Test
        void nothingIsStoredWhenRejected() throws Exception {
            adminBrowser.post(CROPS, "{\"name\":\"Kale\",\"categoryId\":\"" + cabbages + "\",\"expectedToWeek\":30}");

            assertThat(list(adminBrowser, CROPS + "?includeArchived=true")).isEmpty();
        }
    }

    /** AC6 and US-AU-04: only ADMIN changes crops, every role reads them. */
    @Nested
    class Roles {

        @Test
        void kitchenCannotCreateChangeOrArchive() throws Exception {
            assertWriteIsForbidden(loggedIn(colleague(Role.KITCHEN)));
        }

        @Test
        void gardenerWithoutAdminCannotCreateChangeOrArchive() throws Exception {
            assertWriteIsForbidden(loggedIn(colleague(Role.GARDENER)));
        }

        @Test
        void gardenerWhoIsAlsoAdminCanCreate() throws Exception {
            BrowserSession gardenerAdmin = loggedIn(colleague(Role.GARDENER, Role.ADMIN));

            assertThat(gardenerAdmin.post(CROPS, kaleJson("Kale", null, "[]")).statusCode())
                    .isEqualTo(201);
        }

        @Test
        void anonymousUserCannotRead() throws Exception {
            assertThat(new BrowserSession(port).get(CROPS).statusCode()).isEqualTo(401);
        }

        @Test
        void userWithTemporaryPasswordCannotRead() throws Exception {
            var newcomer = colleague(Role.KITCHEN);
            testUsers.requirePasswordChange(newcomer);

            assertThat(loggedIn(newcomer).get(CROPS).statusCode()).isEqualTo(403);
        }

        @Test
        void createWithoutCsrfTokenIsRejected() throws Exception {
            assertThat(adminBrowser
                            .postWithCsrfHeader(CROPS, kaleJson("Kale", null, "[]"), null)
                            .statusCode())
                    .isEqualTo(403);
        }

        private void assertWriteIsForbidden(BrowserSession browser) throws Exception {
            String id = createKale("[]");

            assertThat(browser.post(CROPS, kaleJson("Beetroot", null, "[]")).statusCode())
                    .isEqualTo(403);
            assertThat(browser.put(path(id), kaleJson("Renamed", null, "[]")).statusCode())
                    .isEqualTo(403);
            assertThat(browser.post(path(id) + "/archive", "").statusCode()).isEqualTo(403);
            assertThat(browser.post(path(id) + "/restore", "").statusCode()).isEqualTo(403);
            JsonNode stored = list(adminBrowser, CROPS);
            assertThat(stored.findValuesAsString("name")).containsExactly("Kale");
            assertThat(stored.get(0).get("archived").asBoolean()).isFalse();
        }
    }

    /** US-AU-04: crops from another organisation are never returned or changed. */
    @Nested
    class OrganisationScope {

        private BrowserSession other;
        private String othersCategory;
        private String othersCrop;

        @BeforeEach
        void createOtherOrganisationsCrop() throws Exception {
            other = otherOrganisationsAdmin();
            othersCategory = create(other, CATEGORIES, nameJson("Other cabbages"));
            othersCrop = create(other, CROPS, "{\"name\":\"Other kale\",\"categoryId\":\"" + othersCategory + "\"}");
        }

        @Test
        void otherOrganisationsCropsAreNotListed() throws Exception {
            createKale("[]");

            assertThat(list(adminBrowser, CROPS + "?includeArchived=true").findValuesAsString("name"))
                    .containsExactly("Kale");
        }

        @Test
        void changingArchivingOrRestoringOtherOrganisationsCropGives404() throws Exception {
            assertThat(adminBrowser.put(path(othersCrop), kaleJson("Mine", null, "[]")).statusCode())
                    .isEqualTo(404);
            assertThat(adminBrowser.post(path(othersCrop) + "/archive", "").statusCode()).isEqualTo(404);
            assertThat(adminBrowser.post(path(othersCrop) + "/restore", "").statusCode()).isEqualTo(404);
            JsonNode theirs = list(other, CROPS).get(0);
            assertThat(theirs.get("name").asString()).isEqualTo("Other kale");
            assertThat(theirs.get("archived").asBoolean()).isFalse();
        }

        @Test
        void categoryFromOtherOrganisationIsRejected() throws Exception {
            String body = "{\"name\":\"Kale\",\"categoryId\":\"" + othersCategory + "\"}";

            assertThat(adminBrowser.post(CROPS, body).statusCode()).isEqualTo(404);
        }

        @Test
        void plantFamilyFromOtherOrganisationIsRejected() throws Exception {
            String othersFamily = create(other, PLANT_FAMILIES, nameJson("Brassicaceae"));
            String body = "{\"name\":\"Kale\",\"categoryId\":\"" + cabbages + "\",\"plantFamilyId\":\"" + othersFamily
                    + "\"}";

            assertThat(adminBrowser.post(CROPS, body).statusCode()).isEqualTo(404);
        }

        @Test
        void changingOwnCropToOtherOrganisationsCategoryIsRejected() throws Exception {
            String id = createKale("[]");
            String body = "{\"name\":\"Kale\",\"categoryId\":\"" + othersCategory + "\"}";

            assertThat(adminBrowser.put(path(id), body).statusCode()).isEqualTo(404);
            assertThat(list(adminBrowser, CROPS).get(0).get("categoryId").asString()).isEqualTo(cabbages);
        }

        @Test
        void changingOwnCropToOtherOrganisationsPlantFamilyOrContainerIsRejected() throws Exception {
            String id = createKale("[]");
            String othersFamily = create(other, PLANT_FAMILIES, nameJson("Brassicaceae"));
            String othersCrate =
                    create(other, CONTAINERS, "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":1800}");
            String withOthersFamily = "{\"name\":\"Kale\",\"categoryId\":\"" + cabbages + "\",\"plantFamilyId\":\""
                    + othersFamily + "\"}";

            assertThat(adminBrowser.put(path(id), withOthersFamily).statusCode()).isEqualTo(404);
            assertThat(adminBrowser.put(path(id), kaleJson("Kale", null, "[\"" + othersCrate + "\"]")).statusCode())
                    .isEqualTo(404);
            assertThat(list(adminBrowser, CROPS).get(0).get("containerIds")).isEmpty();
        }

        @Test
        void unknownCropGives404() throws Exception {
            assertThat(adminBrowser.post(path(UUID.randomUUID().toString()) + "/archive", "").statusCode())
                    .isEqualTo(404);
        }
    }

    private String createKale(String containerIds) throws Exception {
        return create(adminBrowser, CROPS, kaleJson("Kale", "Red Russian", containerIds));
    }

    /** "Kale, Red Russian" in Cabbages and Brassicaceae, expected weeks 30–48, as in AC1. */
    private String kaleJson(String name, String variety, String containerIds) {
        return "{\"name\":\"" + name + "\","
                + (variety == null ? "" : "\"variety\":\"" + variety + "\",")
                + "\"categoryId\":\"" + cabbages + "\",\"plantFamilyId\":\"" + brassicaceae + "\","
                + "\"expectedFromWeek\":30,\"expectedToWeek\":48,\"containerIds\":" + containerIds + "}";
    }

    private static String path(String id) {
        return CROPS + "/" + id;
    }
}
