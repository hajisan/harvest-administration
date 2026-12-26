package dk.harvestadmin.crops;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import java.util.UUID;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;

/**
 * US-MD-01 AC4 and AC6 for categories and plant families. Both resources follow the same rules, so
 * every test runs against both paths.
 */
class CategoryAndPlantFamilyIntegrationTests extends MasterDataApi {

    /** AC4: categories and plant families can be created and renamed. */
    @Nested
    class CreateAndRename {

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void adminCreatesAndRenames(String path) throws Exception {
            String id = create(adminBrowser, path, nameJson("Cabbages"));

            assertThat(adminBrowser.put(path + "/" + id, nameJson("Brassicas")).statusCode())
                    .isEqualTo(200);

            JsonNode stored = list(adminBrowser, path);
            assertThat(stored).hasSize(1);
            assertThat(stored.get(0).get("id").asString()).isEqualTo(id);
            assertThat(stored.get(0).get("name").asString()).isEqualTo("Brassicas");
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void listIsSortedByName(String path) throws Exception {
            create(adminBrowser, path, nameJson("Roots"));
            create(adminBrowser, path, nameJson("cabbages"));
            create(adminBrowser, path, nameJson("Herbs"));

            JsonNode stored = list(adminBrowser, path);
            assertThat(stored.findValuesAsString("name")).containsExactly("cabbages", "Herbs", "Roots");
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void nameThatExistsInAnyCaseIsRejectedWithConflict(String path) throws Exception {
            create(adminBrowser, path, nameJson("Cabbages"));

            assertThat(adminBrowser.post(path, nameJson("CABBAGES")).statusCode()).isEqualTo(409);
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void renameToAnotherOnesNameIsRejectedWithConflict(String path) throws Exception {
            create(adminBrowser, path, nameJson("Cabbages"));
            String roots = create(adminBrowser, path, nameJson("Roots"));

            assertThat(adminBrowser.put(path + "/" + roots, nameJson("cabbages")).statusCode())
                    .isEqualTo(409);
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void missingNameIsRejected(String path) throws Exception {
            assertThat(adminBrowser.post(path, nameJson("  ")).statusCode()).isEqualTo(400);
            assertThat(adminBrowser.post(path, "{}").statusCode()).isEqualTo(400);
            assertThat(list(adminBrowser, path)).isEmpty();
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void renamedCategoryOrPlantFamilyStaysOnItsCrops(String path) throws Exception {
            String category = category("Cabbages");
            String family = plantFamily("Brassicaceae");
            create(
                    adminBrowser,
                    CROPS,
                    "{\"name\":\"Kale\",\"categoryId\":\"" + category + "\",\"plantFamilyId\":\"" + family + "\"}");
            String renamed = path.equals(CATEGORIES) ? category : family;

            adminBrowser.put(path + "/" + renamed, nameJson("Renamed"));

            JsonNode crop = list(adminBrowser, CROPS).get(0);
            assertThat(crop.get("categoryId").asString()).isEqualTo(category);
            assertThat(crop.get("plantFamilyId").asString()).isEqualTo(family);
        }
    }

    /** AC6 and US-AU-04: only ADMIN changes them, every role reads them. */
    @Nested
    class Roles {

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void kitchenCannotCreateOrRename(String path) throws Exception {
            String id = create(adminBrowser, path, nameJson("Cabbages"));
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(kitchen.post(path, nameJson("Herbs")).statusCode()).isEqualTo(403);
            assertThat(kitchen.put(path + "/" + id, nameJson("Herbs")).statusCode()).isEqualTo(403);
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void gardenerWithoutAdminCannotCreateOrRename(String path) throws Exception {
            String id = create(adminBrowser, path, nameJson("Cabbages"));
            BrowserSession gardener = loggedIn(colleague(Role.GARDENER));

            assertThat(gardener.post(path, nameJson("Herbs")).statusCode()).isEqualTo(403);
            assertThat(gardener.put(path + "/" + id, nameJson("Herbs")).statusCode()).isEqualTo(403);
            assertThat(list(adminBrowser, path).findValuesAsString("name")).containsExactly("Cabbages");
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void gardenerWhoIsAlsoAdminCanCreate(String path) throws Exception {
            BrowserSession gardenerAdmin = loggedIn(colleague(Role.GARDENER, Role.ADMIN));

            assertThat(gardenerAdmin.post(path, nameJson("Herbs")).statusCode()).isEqualTo(201);
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void allRolesCanRead(String path) throws Exception {
            create(adminBrowser, path, nameJson("Cabbages"));

            for (Role role : Role.values()) {
                assertThat(list(loggedIn(colleague(role)), path).findValuesAsString("name"))
                        .as(role.name())
                        .containsExactly("Cabbages");
            }
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void anonymousUserCannotRead(String path) throws Exception {
            assertThat(new BrowserSession(port).get(path).statusCode()).isEqualTo(401);
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void userWithTemporaryPasswordCannotRead(String path) throws Exception {
            var newcomer = colleague(Role.GARDENER);
            testUsers.requirePasswordChange(newcomer);

            assertThat(loggedIn(newcomer).get(path).statusCode()).isEqualTo(403);
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void createWithoutCsrfTokenIsRejected(String path) throws Exception {
            assertThat(adminBrowser.postWithCsrfHeader(path, nameJson("Herbs"), null).statusCode())
                    .isEqualTo(403);
        }
    }

    /** US-AU-04: data from another organisation is never returned or changed. */
    @Nested
    class OrganisationScope {

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void otherOrganisationsAreNotListedAndMayUseTheSameName(String path) throws Exception {
            create(otherOrganisationsAdmin(), path, nameJson("Cabbages"));

            assertThat(adminBrowser.post(path, nameJson("Cabbages")).statusCode()).isEqualTo(201);
            assertThat(list(adminBrowser, path)).hasSize(1);
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void renamingOtherOrganisationsGives404(String path) throws Exception {
            BrowserSession other = otherOrganisationsAdmin();
            String othersId = create(other, path, nameJson("Cabbages"));

            assertThat(adminBrowser.put(path + "/" + othersId, nameJson("Mine")).statusCode())
                    .isEqualTo(404);
            assertThat(list(other, path).findValuesAsString("name")).containsExactly("Cabbages");
        }

        @ParameterizedTest
        @ValueSource(strings = {CATEGORIES, PLANT_FAMILIES})
        void renamingUnknownGives404(String path) throws Exception {
            assertThat(adminBrowser.put(path + "/" + UUID.randomUUID(), nameJson("Mine")).statusCode())
                    .isEqualTo(404);
        }
    }
}
