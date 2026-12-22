package dk.harvestadmin.containers;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.net.http.HttpResponse;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-MD-03 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ContainerIntegrationTests {

    private static final String CONTAINERS = "/api/v1/containers";

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private ObjectMapper json;

    private AppUser admin;
    private BrowserSession adminBrowser;

    @BeforeEach
    void logInAsAdmin() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
    }

    /** AC1 and AC3: created containers are stored, returned and can be chosen by the gardener. */
    @Nested
    class Create {

        @Test
        void adminCreatesCrateAndHalfCrateAndGardenerCanChooseBoth() throws Exception {
            HttpResponse<String> crate = adminBrowser.post(CONTAINERS, containerJson("Crate", "CRATE", 1800));
            HttpResponse<String> halfCrate =
                    adminBrowser.post(CONTAINERS, containerJson("Half crate", "LOW_CRATE", 650));

            assertThat(crate.statusCode()).isEqualTo(201);
            assertThat(halfCrate.statusCode()).isEqualTo(201);

            BrowserSession gardener = loggedIn(colleague(Role.GARDENER));
            JsonNode list = json.readTree(gardener.get(CONTAINERS).body());
            assertThat(list).hasSize(2);
            assertThat(list.get(0).get("name").asString()).isEqualTo("Crate");
            assertThat(list.get(0).get("tareGrams").asInt()).isEqualTo(1800);
            assertThat(list.get(1).get("name").asString()).isEqualTo("Half crate");
            assertThat(list.get(1).get("tareGrams").asInt()).isEqualTo(650);
        }

        @Test
        void savingReturnsTheStoredContainerForTheConfirmation() throws Exception {
            HttpResponse<String> created = adminBrowser.post(CONTAINERS, containerJson(" Crate ", "CRATE", 1800));

            JsonNode body = json.readTree(created.body());
            assertThat(body.get("id").asString()).isNotBlank();
            assertThat(body.get("name").asString()).isEqualTo("Crate");
            assertThat(body.get("icon").asString()).isEqualTo("CRATE");
            assertThat(body.get("tareGrams").asInt()).isEqualTo(1800);
        }

        @Test
        void nameThatExistsInAnyCaseIsRejectedWithConflict() throws Exception {
            adminBrowser.post(CONTAINERS, containerJson("Crate", "CRATE", 1800));

            HttpResponse<String> duplicate = adminBrowser.post(CONTAINERS, containerJson("crate", "CRATE", 1700));

            assertThat(duplicate.statusCode()).isEqualTo(409);
        }

        @Test
        void sameNameInAnotherOrganisationIsAllowed() throws Exception {
            loggedIn(testUsers.create("Other Admin", Role.ADMIN)).post(CONTAINERS, containerJson("Crate", "CRATE", 1800));

            HttpResponse<String> created = adminBrowser.post(CONTAINERS, containerJson("Crate", "CRATE", 1800));

            assertThat(created.statusCode()).isEqualTo(201);
        }
    }

    /** AC2: invalid containers are rejected. */
    @Nested
    class Validation {

        @Test
        void zeroTareIsRejected() throws Exception {
            assertThat(adminBrowser.post(CONTAINERS, containerJson("Crate", "CRATE", 0)).statusCode())
                    .isEqualTo(400);
        }

        @Test
        void negativeTareIsRejected() throws Exception {
            assertThat(adminBrowser.post(CONTAINERS, containerJson("Crate", "CRATE", -650)).statusCode())
                    .isEqualTo(400);
        }

        @Test
        void missingNameIsRejected() throws Exception {
            assertThat(adminBrowser.post(CONTAINERS, containerJson("  ", "CRATE", 1800)).statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser.post(CONTAINERS, "{\"icon\":\"CRATE\",\"tareGrams\":1800}").statusCode())
                    .isEqualTo(400);
        }

        @Test
        void changeToZeroTareIsRejected() throws Exception {
            String id = create("Crate", "CRATE", 1800);

            assertThat(adminBrowser.put(path(id), containerJson("Crate", "CRATE", 0)).statusCode())
                    .isEqualTo(400);
        }

        @Test
        void nothingIsStoredWhenRejected() throws Exception {
            adminBrowser.post(CONTAINERS, containerJson("Crate", "CRATE", 0));

            assertThat(json.readTree(adminBrowser.get(CONTAINERS).body())).isEmpty();
        }
    }

    /** AC5: the icon is chosen from a fixed set. */
    @Nested
    class Icon {

        @Test
        void adminChoosesIconFromFixedSet() throws Exception {
            for (String icon : new String[] {"CRATE", "LOW_CRATE", "BUCKET", "TUB", "BAG"}) {
                HttpResponse<String> created = adminBrowser.post(CONTAINERS, containerJson("C " + icon, icon, 100));
                assertThat(created.statusCode()).isEqualTo(201);
                assertThat(json.readTree(created.body()).get("icon").asString()).isEqualTo(icon);
            }
        }

        @Test
        void unknownIconIsRejected() throws Exception {
            assertThat(adminBrowser.post(CONTAINERS, containerJson("Crate", "HALF_CRATE", 1800)).statusCode())
                    .isEqualTo(400);
        }

        @Test
        void missingIconIsRejected() throws Exception {
            assertThat(adminBrowser.post(CONTAINERS, "{\"name\":\"Crate\",\"tareGrams\":1800}").statusCode())
                    .isEqualTo(400);
        }

        @Test
        void adminChangesNameIconAndTare() throws Exception {
            String id = create("Crate", "CRATE", 1800);

            HttpResponse<String> changed = adminBrowser.put(path(id), containerJson("Low crate", "LOW_CRATE", 900));

            assertThat(changed.statusCode()).isEqualTo(200);
            JsonNode stored = json.readTree(adminBrowser.get(CONTAINERS).body()).get(0);
            assertThat(stored.get("id").asString()).isEqualTo(id);
            assertThat(stored.get("name").asString()).isEqualTo("Low crate");
            assertThat(stored.get("icon").asString()).isEqualTo("LOW_CRATE");
            assertThat(stored.get("tareGrams").asInt()).isEqualTo(900);
        }

        @Test
        void changeToAnotherContainersNameIsRejectedWithConflict() throws Exception {
            create("Crate", "CRATE", 1800);
            String bucket = create("Bucket", "BUCKET", 400);

            assertThat(adminBrowser.put(path(bucket), containerJson("CRATE", "BUCKET", 400)).statusCode())
                    .isEqualTo(409);
        }

        @Test
        void changeKeepingItsOwnNameInAnotherCaseIsAllowed() throws Exception {
            String id = create("Crate", "CRATE", 1800);

            assertThat(adminBrowser.put(path(id), containerJson("crate", "CRATE", 1750)).statusCode())
                    .isEqualTo(200);
        }
    }

    /** US-BE-01 AC14: an administrator sets that a container counts as a fraction of another. */
    @Nested
    class CountsAs {

        @Test
        void fractionIsStoredExactlyAndReduced() throws Exception {
            String crate = create("Crate", "CRATE", 1800);
            String thirdCrate = create("Third crate", "LOW_CRATE", 500);

            HttpResponse<String> changed =
                    adminBrowser.put(path(thirdCrate), countingJson("Third crate", "LOW_CRATE", 500, crate, "2/6"));

            JsonNode countsAs = json.readTree(changed.body()).get("countsAs");
            assertThat(countsAs.get("numerator").asInt()).isEqualTo(1);
            assertThat(countsAs.get("denominator").asInt()).isEqualTo(3);
        }

        @Test
        void adminSetsThatHalfCrateCountsAsHalfACrateAndEveryRoleReadsIt() throws Exception {
            String crate = create("Crate", "CRATE", 1800);
            String halfCrate = create("Half crate", "LOW_CRATE", 650);

            HttpResponse<String> changed =
                    adminBrowser.put(path(halfCrate), countingJson("Half crate", "LOW_CRATE", 650, crate, "1/2"));

            assertThat(changed.statusCode()).isEqualTo(200);
            JsonNode countsAs = json.readTree(changed.body()).get("countsAs");
            assertThat(countsAs.get("containerId").asString()).isEqualTo(crate);
            assertThat(countsAs.get("numerator").asInt()).isEqualTo(1);
            assertThat(countsAs.get("denominator").asInt()).isEqualTo(2);
            for (Role role : Role.values()) {
                JsonNode listed = byName(loggedIn(colleague(role)).get(CONTAINERS), "Half crate");
                assertThat(listed.get("countsAs").get("denominator").asInt()).as(role.name())
                        .isEqualTo(2);
            }
            assertThat(byName(adminBrowser.get(CONTAINERS), "Crate").has("countsAs")).isFalse();
        }

        @Test
        void adminCreatesAContainerThatCountsAsAFractionOfAnother() throws Exception {
            String crate = create("Crate", "CRATE", 1800);

            HttpResponse<String> created =
                    adminBrowser.post(CONTAINERS, countingJson("Quarter crate", "LOW_CRATE", 400, crate, "1/4"));

            assertThat(created.statusCode()).isEqualTo(201);
            assertThat(json.readTree(created.body()).get("countsAs").get("denominator").asInt())
                    .isEqualTo(4);
        }

        @Test
        void changingWithoutCountsAsClearsIt() throws Exception {
            String crate = create("Crate", "CRATE", 1800);
            String halfCrate = create("Half crate", "LOW_CRATE", 650);
            adminBrowser.put(path(halfCrate), countingJson("Half crate", "LOW_CRATE", 650, crate, "1/2"));

            HttpResponse<String> changed = adminBrowser.put(path(halfCrate), containerJson("Half crate", "LOW_CRATE", 650));

            assertThat(changed.statusCode()).isEqualTo(200);
            assertThat(byName(adminBrowser.get(CONTAINERS), "Half crate").has("countsAs")).isFalse();
        }

        @Test
        void containerCannotCountAsItself() throws Exception {
            String crate = create("Crate", "CRATE", 1800);

            assertThat(adminBrowser.put(path(crate), countingJson("Crate", "CRATE", 1800, crate, "1/1")).statusCode())
                    .isEqualTo(400);
        }

        @Test
        void numeratorOrDenominatorThatIsMissingOrNotAWholeNumberFromOneToNinetyNineIsRejected() throws Exception {
            String crate = create("Crate", "CRATE", 1800);
            String halfCrate = create("Half crate", "LOW_CRATE", 650);

            for (String fraction : new String[] {"0/2", "1/0", "-1/2", "100/1", "1/100", "null/2", "1/null", "0.5/1"}) {
                assertThat(adminBrowser
                                .put(path(halfCrate), countingJson("Half crate", "LOW_CRATE", 650, crate, fraction))
                                .statusCode())
                        .as(fraction)
                        .isEqualTo(400);
            }
            assertThat(byName(adminBrowser.get(CONTAINERS), "Half crate").has("countsAs")).isFalse();
        }

        @Test
        void containerCountedAsMustNotCountAsAThirdContainer() throws Exception {
            String crate = create("Crate", "CRATE", 1800);
            String halfCrate = create("Half crate", "LOW_CRATE", 650);
            String quarterCrate = create("Quarter crate", "LOW_CRATE", 400);
            adminBrowser.put(path(halfCrate), countingJson("Half crate", "LOW_CRATE", 650, crate, "1/2"));

            HttpResponse<String> twoLevels = adminBrowser.put(
                    path(quarterCrate), countingJson("Quarter crate", "LOW_CRATE", 400, halfCrate, "1/2"));

            assertThat(twoLevels.statusCode()).isEqualTo(400);
        }

        @Test
        void containerThatOthersCountAsCannotItselfCountAsAnother() throws Exception {
            String crate = create("Crate", "CRATE", 1800);
            String halfCrate = create("Half crate", "LOW_CRATE", 650);
            String pallet = create("Pallet", "CRATE", 9000);
            adminBrowser.put(path(halfCrate), countingJson("Half crate", "LOW_CRATE", 650, crate, "1/2"));

            HttpResponse<String> twoLevels =
                    adminBrowser.put(path(crate), countingJson("Crate", "CRATE", 1800, pallet, "1/10"));

            assertThat(twoLevels.statusCode()).isEqualTo(400);
        }

        @Test
        void containerInAnotherOrganisationCannotBeCountedAs() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String othersCrate = json.readTree(otherAdmin
                            .post(CONTAINERS, containerJson("Crate", "CRATE", 1800))
                            .body())
                    .get("id")
                    .asString();
            String halfCrate = create("Half crate", "LOW_CRATE", 650);

            HttpResponse<String> changed =
                    adminBrowser.put(path(halfCrate), countingJson("Half crate", "LOW_CRATE", 650, othersCrate, "1/2"));
            HttpResponse<String> created =
                    adminBrowser.post(CONTAINERS, countingJson("Low crate", "LOW_CRATE", 650, othersCrate, "1/2"));

            assertThat(changed.statusCode()).isEqualTo(404);
            assertThat(created.statusCode()).isEqualTo(404);
        }

        @Test
        void kitchenAndGardenerWithoutAdminCannotSetIt() throws Exception {
            String crate = create("Crate", "CRATE", 1800);
            String halfCrate = create("Half crate", "LOW_CRATE", 650);
            String body = countingJson("Half crate", "LOW_CRATE", 650, crate, "1/2");

            assertThat(loggedIn(colleague(Role.KITCHEN)).put(path(halfCrate), body).statusCode())
                    .isEqualTo(403);
            assertThat(loggedIn(colleague(Role.GARDENER)).put(path(halfCrate), body).statusCode())
                    .isEqualTo(403);
            assertThat(byName(adminBrowser.get(CONTAINERS), "Half crate").has("countsAs")).isFalse();
        }

        private JsonNode byName(HttpResponse<String> list, String name) throws Exception {
            for (JsonNode container : json.readTree(list.body())) {
                if (container.get("name").asString().equals(name)) {
                    return container;
                }
            }
            throw new AssertionError("No container called " + name);
        }
    }

    /** AC6 and US-AU-04: only ADMIN changes containers, every role reads them. */
    @Nested
    class Roles {

        @Test
        void kitchenCannotCreateOrChange() throws Exception {
            String id = create("Crate", "CRATE", 1800);
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(kitchen.post(CONTAINERS, containerJson("Bag", "BAG", 10)).statusCode())
                    .isEqualTo(403);
            assertThat(kitchen.put(path(id), containerJson("Crate", "CRATE", 1)).statusCode())
                    .isEqualTo(403);
        }

        @Test
        void gardenerWithoutAdminCannotCreateOrChange() throws Exception {
            String id = create("Crate", "CRATE", 1800);
            BrowserSession gardener = loggedIn(colleague(Role.GARDENER));

            assertThat(gardener.post(CONTAINERS, containerJson("Bag", "BAG", 10)).statusCode())
                    .isEqualTo(403);
            assertThat(gardener.put(path(id), containerJson("Crate", "CRATE", 1)).statusCode())
                    .isEqualTo(403);
            assertThat(json.readTree(adminBrowser.get(CONTAINERS).body()).get(0).get("tareGrams").asInt())
                    .isEqualTo(1800);
        }

        @Test
        void gardenerWhoIsAlsoAdminCanCreate() throws Exception {
            BrowserSession gardenerAdmin = loggedIn(colleague(Role.GARDENER, Role.ADMIN));

            assertThat(gardenerAdmin.post(CONTAINERS, containerJson("Bag", "BAG", 10)).statusCode())
                    .isEqualTo(201);
        }

        @Test
        void allRolesCanRead() throws Exception {
            create("Crate", "CRATE", 1800);

            for (Role role : Role.values()) {
                HttpResponse<String> list = loggedIn(colleague(role)).get(CONTAINERS);
                assertThat(list.statusCode()).as(role.name()).isEqualTo(200);
                assertThat(list.body()).as(role.name()).contains("\"name\":\"Crate\"");
            }
        }

        @Test
        void userWithTemporaryPasswordCannotRead() throws Exception {
            AppUser newcomer = colleague(Role.GARDENER);
            testUsers.requirePasswordChange(newcomer);

            assertThat(loggedIn(newcomer).get(CONTAINERS).statusCode()).isEqualTo(403);
        }

        @Test
        void anonymousUserCannotRead() throws Exception {
            assertThat(new BrowserSession(port).get(CONTAINERS).statusCode()).isEqualTo(401);
        }

        @Test
        void createWithoutCsrfTokenIsRejected() throws Exception {
            assertThat(adminBrowser
                            .postWithCsrfHeader(CONTAINERS, containerJson("Bag", "BAG", 10), null)
                            .statusCode())
                    .isEqualTo(403);
        }
    }

    /** US-AU-04: data from another organisation is never returned. */
    @Nested
    class OrganisationScope {

        @Test
        void otherOrganisationsContainersAreNotListed() throws Exception {
            loggedIn(testUsers.create("Other Admin", Role.ADMIN))
                    .post(CONTAINERS, containerJson("Other crate", "CRATE", 1800));
            create("Crate", "CRATE", 1800);

            JsonNode list = json.readTree(adminBrowser.get(CONTAINERS).body());

            assertThat(list).hasSize(1);
            assertThat(list.get(0).get("name").asString()).isEqualTo("Crate");
        }

        @Test
        void changingOtherOrganisationsContainerGives404() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String othersId = json.readTree(otherAdmin
                            .post(CONTAINERS, containerJson("Other crate", "CRATE", 1800))
                            .body())
                    .get("id")
                    .asString();

            HttpResponse<String> changed = adminBrowser.put(path(othersId), containerJson("Mine", "BAG", 1));

            assertThat(changed.statusCode()).isEqualTo(404);
            assertThat(otherAdmin.get(CONTAINERS).body()).contains("\"name\":\"Other crate\"");
        }

        @Test
        void changingUnknownContainerGives404() throws Exception {
            assertThat(adminBrowser.put(path(UUID.randomUUID().toString()), containerJson("Crate", "CRATE", 1))
                            .statusCode())
                    .isEqualTo(404);
        }
    }

    private String create(String name, String icon, int tareGrams) throws Exception {
        HttpResponse<String> created = adminBrowser.post(CONTAINERS, containerJson(name, icon, tareGrams));
        assertThat(created.statusCode()).isEqualTo(201);
        return json.readTree(created.body()).get("id").asString();
    }

    private AppUser colleague(Role... roles) {
        return testUsers.createIn(admin.getOrganisationId(), "Test Colleague", roles);
    }

    private BrowserSession loggedIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }

    private static String path(String id) {
        return CONTAINERS + "/" + id;
    }

    /** A container that counts as {@code fraction} ("1/2", or "null/2" for a missing numerator) of another. */
    private static String countingJson(String name, String icon, int tareGrams, String countsAsId, String fraction) {
        String[] terms = fraction.split("/");
        return "{\"name\":\"" + name + "\",\"icon\":\"" + icon + "\",\"tareGrams\":" + tareGrams
                + ",\"countsAs\":{\"containerId\":\"" + countsAsId + "\",\"numerator\":" + terms[0]
                + ",\"denominator\":" + terms[1] + "}}";
    }

    private static String containerJson(String name, String icon, int tareGrams) {
        return "{\"name\":\"" + name + "\",\"icon\":\"" + icon + "\",\"tareGrams\":" + tareGrams + "}";
    }
}
