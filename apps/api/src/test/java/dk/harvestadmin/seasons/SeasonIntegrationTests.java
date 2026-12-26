package dk.harvestadmin.seasons;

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
 * US-MD-04 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class SeasonIntegrationTests {

    private static final String SEASONS = "/api/v1/seasons";
    private static final String YEAR_2026 = "?year=2026";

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

    /** AC1: week 49 to week 12 is saved as a season across the turn of the year. */
    @Nested
    class AcrossTheNewYear {

        @Test
        void winterFromWeek49ToWeek12IsSavedAcrossTheNewYear() throws Exception {
            HttpResponse<String> created = adminBrowser.post(SEASONS + YEAR_2026, seasonJson("Winter", 49, 12));

            assertThat(created.statusCode()).isEqualTo(201);
            JsonNode winter = list(adminBrowser, 2026).get(0);
            assertThat(winter.get("name").asString()).isEqualTo("Winter");
            assertThat(winter.get("fromWeek").asInt()).isEqualTo(49);
            assertThat(winter.get("toWeek").asInt()).isEqualTo(12);
            assertThat(winter.get("spansNewYear").asBoolean()).isTrue();
        }

        @Test
        void listIsInTheOrderTheSeasonsStart() throws Exception {
            create("Winter", 49, 12);
            create("Summer", 23, 48);
            create("Spring", 13, 22);
            create("Autumn", 36, 48);

            assertThat(names(list(adminBrowser, 2026))).containsExactly("Spring", "Summer", "Autumn", "Winter");
        }

        @Test
        void adminChangesNameAndWeeks() throws Exception {
            String id = create("Winter", 49, 12);

            HttpResponse<String> changed = adminBrowser.put(path(id) + YEAR_2026, seasonJson(" Late winter ", 1, 12));

            assertThat(changed.statusCode()).isEqualTo(200);
            JsonNode season = json.readTree(changed.body());
            assertThat(season.get("name").asString()).isEqualTo("Late winter");
            assertThat(season.get("spansNewYear").asBoolean()).isFalse();
        }

        @Test
        void adminDeletesSeason() throws Exception {
            String id = create("Winter", 49, 12);

            assertThat(adminBrowser.delete(path(id)).statusCode()).isEqualTo(204);
            assertThat(list(adminBrowser, 2026)).isEmpty();
        }
    }

    /** AC2: a season across the new year belongs to the year it starts in. */
    @Nested
    class YearItBelongsTo {

        @Test
        void listForAYearShowsTheWinterThatStartsThatYear() throws Exception {
            create("Winter", 49, 12);

            JsonNode winter2026 = list(adminBrowser, 2026).get(0);

            assertThat(winter2026.get("year").asInt()).isEqualTo(2026);
            assertThat(winter2026.get("startsOn").asString()).isEqualTo("2026-11-30");
            assertThat(winter2026.get("endsOn").asString()).isEqualTo("2027-03-28");
        }

        @Test
        void winterInJanuaryBelongsToThePreviousYear() throws Exception {
            create("Winter", 49, 12);

            // Winter 2027 starts in December 2027, so January and March 2027 are part of winter 2026.
            JsonNode winter2027 = list(adminBrowser, 2027).get(0);

            assertThat(winter2027.get("startsOn").asString()).isEqualTo("2027-12-06");
            assertThat(winter2027.get("endsOn").asString()).isEqualTo("2028-03-26");
        }

        @Test
        void listWithoutAValidYearIsRejected() throws Exception {
            assertThat(adminBrowser.get(SEASONS).statusCode()).isEqualTo(400);
            assertThat(adminBrowser.get(SEASONS + "?year=1999").statusCode()).isEqualTo(400);
            assertThat(adminBrowser.get(SEASONS + "?year=2101").statusCode()).isEqualTo(400);
        }
    }

    /** AC4: week numbers follow ISO 8601, from 1 to 53. */
    @Nested
    class Iso8601 {

        @Test
        void week53IsAcceptedAndMeansTheLastWeekInAYearWith52() throws Exception {
            create("Late autumn", 36, 53);

            assertThat(list(adminBrowser, 2026).get(0).get("endsOn").asString()).isEqualTo("2027-01-03");
            assertThat(list(adminBrowser, 2027).get(0).get("endsOn").asString()).isEqualTo("2028-01-02");
        }

        @Test
        void weekOutside1To53IsRejected() throws Exception {
            assertThat(adminBrowser.post(SEASONS + YEAR_2026, seasonJson("Winter", 0, 12)).statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser.post(SEASONS + YEAR_2026, seasonJson("Winter", 49, 54)).statusCode())
                    .isEqualTo(400);
            assertThat(list(adminBrowser, 2026)).isEmpty();
        }

        @Test
        void missingNameOrWeekIsRejected() throws Exception {
            assertThat(adminBrowser.post(SEASONS + YEAR_2026, seasonJson("  ", 49, 12)).statusCode())
                    .isEqualTo(400);
            assertThat(adminBrowser.post(SEASONS + YEAR_2026, "{\"name\":\"Winter\",\"fromWeek\":49}").statusCode())
                    .isEqualTo(400);
            assertThat(list(adminBrowser, 2026)).isEmpty();
        }

        @Test
        void nameThatExistsInAnyCaseIsRejectedWithConflict() throws Exception {
            create("Winter", 49, 12);
            String summer = create("Summer", 23, 48);

            assertThat(adminBrowser.post(SEASONS + YEAR_2026, seasonJson("WINTER", 1, 5)).statusCode())
                    .isEqualTo(409);
            assertThat(adminBrowser.put(path(summer) + YEAR_2026, seasonJson("winter", 23, 48)).statusCode())
                    .isEqualTo(409);
        }

        @Test
        void overlappingSeasonsAreAllowed() throws Exception {
            create("Summer", 23, 48);

            assertThat(adminBrowser.post(SEASONS + YEAR_2026, seasonJson("Autumn", 36, 48)).statusCode())
                    .isEqualTo(201);
        }
    }

    /** AC5 and US-AU-04: only ADMIN creates, changes and deletes seasons, every role reads them. */
    @Nested
    class Roles {

        @Test
        void kitchenCannotCreateChangeOrDeleteSeasons() throws Exception {
            assertCannotCreateChangeOrDelete(loggedIn(colleague(Role.KITCHEN)));
        }

        @Test
        void gardenerWithoutAdminCannotCreateChangeOrDeleteSeasons() throws Exception {
            assertCannotCreateChangeOrDelete(loggedIn(colleague(Role.GARDENER)));
        }

        @Test
        void gardenerWhoIsAlsoAdminCanCreateSeasons() throws Exception {
            BrowserSession gardenerAdmin = loggedIn(colleague(Role.GARDENER, Role.ADMIN));

            assertThat(gardenerAdmin.post(SEASONS + YEAR_2026, seasonJson("Winter", 49, 12)).statusCode())
                    .isEqualTo(201);
        }

        @Test
        void everyRoleCanReadSeasons() throws Exception {
            create("Winter", 49, 12);

            for (Role role : Role.values()) {
                HttpResponse<String> list = loggedIn(colleague(role)).get(SEASONS + YEAR_2026);
                assertThat(list.statusCode()).as(role.name()).isEqualTo(200);
                assertThat(list.body()).as(role.name()).contains("\"name\":\"Winter\"");
            }
        }

        @Test
        void userWithTemporaryPasswordCannotReadSeasons() throws Exception {
            AppUser newcomer = colleague(Role.GARDENER);
            testUsers.requirePasswordChange(newcomer);

            assertThat(loggedIn(newcomer).get(SEASONS + YEAR_2026).statusCode()).isEqualTo(403);
        }

        @Test
        void anonymousUserCannotReadSeasons() throws Exception {
            assertThat(new BrowserSession(port).get(SEASONS + YEAR_2026).statusCode()).isEqualTo(401);
        }

        @Test
        void createWithoutCsrfTokenIsRejected() throws Exception {
            assertThat(adminBrowser
                            .postWithCsrfHeader(SEASONS + YEAR_2026, seasonJson("Winter", 49, 12), null)
                            .statusCode())
                    .isEqualTo(403);
            assertThat(list(adminBrowser, 2026)).isEmpty();
        }

        private void assertCannotCreateChangeOrDelete(BrowserSession browser) throws Exception {
            String id = create("Winter", 49, 12);

            List<HttpResponse<String>> attempts = List.of(
                    browser.post(SEASONS + YEAR_2026, seasonJson("Summer", 23, 48)),
                    browser.put(path(id) + YEAR_2026, seasonJson("Winter", 1, 12)),
                    browser.delete(path(id)));

            assertThat(attempts).allSatisfy(response -> assertThat(response.statusCode()).isEqualTo(403));
            JsonNode stored = list(adminBrowser, 2026);
            assertThat(names(stored)).containsExactly("Winter");
            assertThat(stored.get(0).get("fromWeek").asInt()).isEqualTo(49);
        }
    }

    /** AC3 and US-AU-04: each organisation has its own seasons, others give 404 and are never listed. */
    @Nested
    class OrganisationScope {

        @Test
        void eachOrganisationHasItsOwnSeasons() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            otherAdmin.post(SEASONS + YEAR_2026, seasonJson("High season", 20, 35));
            create("Winter", 49, 12);

            assertThat(names(list(adminBrowser, 2026))).containsExactly("Winter");
            assertThat(names(list(otherAdmin, 2026))).containsExactly("High season");
        }

        @Test
        void sameNameInAnotherOrganisationIsAllowed() throws Exception {
            loggedIn(testUsers.create("Other Admin", Role.ADMIN)).post(SEASONS + YEAR_2026, seasonJson("Winter", 45, 8));

            assertThat(adminBrowser.post(SEASONS + YEAR_2026, seasonJson("Winter", 49, 12)).statusCode())
                    .isEqualTo(201);
        }

        @Test
        void otherOrganisationsSeasonIsNotFound() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String othersId = json.readTree(otherAdmin
                            .post(SEASONS + YEAR_2026, seasonJson("Winter", 45, 8))
                            .body())
                    .get("id")
                    .asString();

            assertThat(adminBrowser.put(path(othersId) + YEAR_2026, seasonJson("Mine", 1, 2)).statusCode())
                    .isEqualTo(404);
            assertThat(adminBrowser.delete(path(othersId)).statusCode()).isEqualTo(404);
            JsonNode theirs = list(otherAdmin, 2026).get(0);
            assertThat(theirs.get("name").asString()).isEqualTo("Winter");
            assertThat(theirs.get("fromWeek").asInt()).isEqualTo(45);
        }

        @Test
        void unknownSeasonIsNotFound() throws Exception {
            String unknown = path(UUID.randomUUID().toString());

            assertThat(adminBrowser.put(unknown + YEAR_2026, seasonJson("Winter", 49, 12)).statusCode())
                    .isEqualTo(404);
            assertThat(adminBrowser.delete(unknown).statusCode()).isEqualTo(404);
        }
    }

    private String create(String name, int fromWeek, int toWeek) throws Exception {
        HttpResponse<String> created = adminBrowser.post(SEASONS + YEAR_2026, seasonJson(name, fromWeek, toWeek));
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json.readTree(created.body()).get("id").asString();
    }

    private JsonNode list(BrowserSession browser, int year) throws Exception {
        HttpResponse<String> response = browser.get(SEASONS + "?year=" + year);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private AppUser colleague(Role... roles) {
        return testUsers.createIn(admin.getOrganisationId(), "Test Colleague", roles);
    }

    private BrowserSession loggedIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }

    private static List<String> names(JsonNode list) {
        List<String> names = new ArrayList<>();
        list.forEach(season -> names.add(season.get("name").asString()));
        return names;
    }

    private static String path(String id) {
        return SEASONS + "/" + id;
    }

    private static String seasonJson(String name, int fromWeek, int toWeek) {
        return "{\"name\":\"" + name + "\",\"fromWeek\":" + fromWeek + ",\"toWeek\":" + toWeek + "}";
    }
}
