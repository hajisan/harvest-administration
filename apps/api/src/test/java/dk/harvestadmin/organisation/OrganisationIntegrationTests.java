package dk.harvestadmin.organisation;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.net.http.HttpResponse;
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
 * US-MD-05 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04. The numbers
 * are fictional (AC2).
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class OrganisationIntegrationTests {

    private static final String ORGANISATION = "/api/v1/organisation";
    private static final String CERT_NUMBER = ORGANISATION + "/organic-cert-number";
    private static final String FICTIONAL_NUMBER = "DK-ØKO-000";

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

    /** AC1: the administrator enters the number once, and it can be read wherever it is shown. */
    @Nested
    class CertNumber {

        @Test
        void organisationHasNoCertNumberUntilOneIsEntered() throws Exception {
            JsonNode organisation = own(adminBrowser);

            assertThat(organisation.get("name").asString()).isEqualTo("Test Farm");
            assertThat(organisation.has("organicCertNumber")).isFalse();
        }

        @Test
        void adminEntersCertNumberAndEveryRoleReadsIt() throws Exception {
            HttpResponse<String> changed = adminBrowser.put(CERT_NUMBER, certNumberJson(" " + FICTIONAL_NUMBER + " "));

            assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
            assertThat(json.readTree(changed.body()).get("organicCertNumber").asString())
                    .isEqualTo(FICTIONAL_NUMBER);
            for (Role role : Role.values()) {
                JsonNode organisation = own(loggedIn(colleague(role)));
                assertThat(organisation.get("organicCertNumber").asString())
                        .as(role.name())
                        .isEqualTo(FICTIONAL_NUMBER);
            }
        }

        @Test
        void adminChangesCertNumber() throws Exception {
            enter(FICTIONAL_NUMBER);

            enter("DK-ØKO-001");

            assertThat(own(adminBrowser).get("organicCertNumber").asString()).isEqualTo("DK-ØKO-001");
        }

        @Test
        void adminRemovesCertNumberWithAnEmptyValue() throws Exception {
            enter(FICTIONAL_NUMBER);

            enter("");

            assertThat(own(adminBrowser).has("organicCertNumber")).isFalse();
        }

        @Test
        void tooLongCertNumberIsRejected() throws Exception {
            enter(FICTIONAL_NUMBER);

            assertThat(adminBrowser.put(CERT_NUMBER, certNumberJson("9".repeat(51))).statusCode())
                    .isEqualTo(400);
            assertThat(own(adminBrowser).get("organicCertNumber").asString()).isEqualTo(FICTIONAL_NUMBER);
        }
    }

    /** US-AU-04: every role reads, only ADMIN changes. */
    @Nested
    class Roles {

        @Test
        void kitchenCannotChangeCertNumber() throws Exception {
            assertCannotChange(loggedIn(colleague(Role.KITCHEN)));
        }

        @Test
        void gardenerWithoutAdminCannotChangeCertNumber() throws Exception {
            assertCannotChange(loggedIn(colleague(Role.GARDENER)));
        }

        @Test
        void gardenerWhoIsAlsoAdminCanChangeCertNumber() throws Exception {
            BrowserSession gardenerAdmin = loggedIn(colleague(Role.GARDENER, Role.ADMIN));

            assertThat(gardenerAdmin.put(CERT_NUMBER, certNumberJson(FICTIONAL_NUMBER)).statusCode())
                    .isEqualTo(200);
        }

        @Test
        void userWithTemporaryPasswordCannotReadOrganisation() throws Exception {
            AppUser newcomer = colleague(Role.GARDENER);
            testUsers.requirePasswordChange(newcomer);

            assertThat(loggedIn(newcomer).get(ORGANISATION).statusCode()).isEqualTo(403);
        }

        @Test
        void anonymousUserCannotReadOrganisation() throws Exception {
            assertThat(new BrowserSession(port).get(ORGANISATION).statusCode()).isEqualTo(401);
        }

        @Test
        void changeWithoutCsrfTokenIsRejected() throws Exception {
            assertThat(adminBrowser
                            .putWithCsrfHeader(CERT_NUMBER, certNumberJson(FICTIONAL_NUMBER), null)
                            .statusCode())
                    .isEqualTo(403);
            assertThat(own(adminBrowser).has("organicCertNumber")).isFalse();
        }

        private void assertCannotChange(BrowserSession browser) throws Exception {
            enter(FICTIONAL_NUMBER);

            assertThat(browser.put(CERT_NUMBER, certNumberJson("DK-ØKO-001")).statusCode())
                    .isEqualTo(403);
            assertThat(own(adminBrowser).get("organicCertNumber").asString()).isEqualTo(FICTIONAL_NUMBER);
        }
    }

    /** US-AU-04: a user only ever sees and changes their own organisation. */
    @Nested
    class OrganisationScope {

        @Test
        void otherOrganisationsCertNumberIsNeverReturned() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            otherAdmin.put(CERT_NUMBER, certNumberJson("DK-ØKO-999"));

            assertThat(own(adminBrowser).has("organicCertNumber")).isFalse();
        }

        @Test
        void changeOnlyAffectsOwnOrganisation() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            otherAdmin.put(CERT_NUMBER, certNumberJson("DK-ØKO-999"));

            enter(FICTIONAL_NUMBER);

            assertThat(own(otherAdmin).get("organicCertNumber").asString()).isEqualTo("DK-ØKO-999");
            assertThat(own(adminBrowser).get("organicCertNumber").asString()).isEqualTo(FICTIONAL_NUMBER);
        }
    }

    private void enter(String number) throws Exception {
        HttpResponse<String> changed = adminBrowser.put(CERT_NUMBER, certNumberJson(number));
        assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
    }

    private JsonNode own(BrowserSession browser) throws Exception {
        HttpResponse<String> response = browser.get(ORGANISATION);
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

    private static String certNumberJson(String number) {
        return "{\"organicCertNumber\":\"" + number + "\"}";
    }
}
