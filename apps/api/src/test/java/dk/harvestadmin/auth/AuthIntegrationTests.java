package dk.harvestadmin.auth;

import static dk.harvestadmin.auth.BrowserSession.loginJson;
import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import jakarta.servlet.ServletContext;
import java.net.http.HttpResponse;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;

/**
 * US-AU-01 against the running application and a real PostgreSQL database. Requests go over
 * HTTP with cookies, as from the web app, so the whole security filter chain is exercised.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AuthIntegrationTests {

    private static final String SESSION_COOKIE = SecurityConfig.SESSION_COOKIE;

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private ServletContext servletContext;

    private BrowserSession browser;

    @BeforeEach
    void openBrowser() {
        browser = new BrowserSession(port);
    }

    /** AC1: a valid login creates a session, and the roles decide the start page. */
    @Nested
    class ValidLogin {

        @Test
        void loginWithValidCredentialsCreatesSessionAndReturnsUserWithRoles() throws Exception {
            AppUser user = testUsers.create("Test Gardener", Role.GARDENER, Role.ADMIN);

            HttpResponse<String> login = browser.login(user.getEmail(), TestUsers.PASSWORD);

            assertThat(login.statusCode()).isEqualTo(200);
            assertThat(login.body())
                    .contains("\"email\":\"" + user.getEmail() + "\"")
                    .contains("\"roles\":[\"GARDENER\",\"ADMIN\"]")
                    .doesNotContain("password");
            HttpResponse<String> me = browser.get("/api/v1/auth/me");
            assertThat(me.statusCode()).isEqualTo(200);
            assertThat(me.body()).contains("\"name\":\"Test Gardener\"");
        }

        @Test
        void sessionCookieIsHttpOnlySecureAndSameSiteLax() throws Exception {
            AppUser user = testUsers.create("Test Kitchen", Role.KITCHEN);

            HttpResponse<String> login = browser.login(user.getEmail(), TestUsers.PASSWORD);

            String sessionCookie = login.headers().allValues("Set-Cookie").stream()
                    .filter(header -> header.startsWith(SESSION_COOKIE + "="))
                    .findFirst()
                    .orElseThrow();
            assertThat(sessionCookie).contains("HttpOnly").contains("Secure").contains("SameSite=Lax");
        }

        /** US-OF-02: a session lasts a working day without requests, e.g. weighing without a connection. */
        @Test
        void aSessionLastsTwelveHoursWithoutRequests() {
            assertThat(servletContext.getSessionTimeout()).as("minutes").isEqualTo(12 * 60);
        }

        @Test
        void emailIsMatchedRegardlessOfCase() throws Exception {
            AppUser user = testUsers.create("Test Gardener", Role.GARDENER);

            HttpResponse<String> login = browser.login(user.getEmail().toUpperCase(), TestUsers.PASSWORD);

            assertThat(login.statusCode()).isEqualTo(200);
        }

        @Test
        void loginChangesSessionIdSoAPlantedSessionIsUseless() throws Exception {
            AppUser user = testUsers.create("Test Gardener", Role.GARDENER);
            browser.login(user.getEmail(), TestUsers.PASSWORD);
            String sessionBefore = browser.cookie(SESSION_COOKIE);

            browser.login(user.getEmail(), TestUsers.PASSWORD);

            assertThat(browser.cookie(SESSION_COOKIE)).isNotNull().isNotEqualTo(sessionBefore);
        }
    }

    /** AC2: a failed login does not reveal whether the e-mail exists. */
    @Nested
    class FailedLogin {

        @Test
        void wrongPasswordAndUnknownEmailGiveIdenticalResponses() throws Exception {
            AppUser user = testUsers.create("Test Gardener", Role.GARDENER);

            HttpResponse<String> wrongPassword = browser.login(user.getEmail(), "wrong-password");
            HttpResponse<String> unknownEmail = browser.login(unusedEmail(), "wrong-password");

            assertThat(wrongPassword.statusCode()).isEqualTo(401);
            assertThat(unknownEmail.statusCode()).isEqualTo(401);
            assertThat(wrongPassword.body()).isEqualTo(unknownEmail.body()).contains("Wrong e-mail or password");
            assertThat(browser.cookie(SESSION_COOKIE)).isNull();
        }

        @Test
        void inactiveUserGetsTheSameGeneralError() throws Exception {
            AppUser user = testUsers.create("Former Gardener", Role.GARDENER);
            testUsers.deactivate(user);

            HttpResponse<String> inactive = browser.login(user.getEmail(), TestUsers.PASSWORD);
            HttpResponse<String> unknownEmail = browser.login(unusedEmail(), TestUsers.PASSWORD);

            assertThat(inactive.statusCode()).isEqualTo(401);
            assertThat(inactive.body()).isEqualTo(unknownEmail.body());
        }

        @Test
        void loginWithMissingFieldsIsRejectedAsBadRequest() throws Exception {
            browser.get("/api/v1/auth/me");

            HttpResponse<String> response = browser.post("/api/v1/auth/login", "{\"email\":\"\",\"password\":\"\"}");

            assertThat(response.statusCode()).isEqualTo(400);
        }
    }

    /** AC3: five failed attempts in a row block login for a short period. */
    @Nested
    class BruteForce {

        @Test
        void loginIsBlockedAfterFiveFailedAttemptsEvenWithCorrectPassword() throws Exception {
            AppUser user = testUsers.create("Test Gardener", Role.GARDENER);
            for (int attempt = 1; attempt <= 5; attempt++) {
                assertThat(browser.login(user.getEmail(), "wrong-password").statusCode()).isEqualTo(401);
            }

            HttpResponse<String> blocked = browser.login(user.getEmail(), TestUsers.PASSWORD);

            assertThat(blocked.statusCode()).isEqualTo(429);
            assertThat(blocked.headers().firstValue("Retry-After")).isPresent();
            assertThat(browser.cookie(SESSION_COOKIE)).isNull();
        }

        @Test
        void unknownEmailIsBlockedTheSameWaySoTheBlockRevealsNothing() throws Exception {
            String email = unusedEmail();
            for (int attempt = 1; attempt <= 5; attempt++) {
                browser.login(email, "wrong-password");
            }

            assertThat(browser.login(email, "wrong-password").statusCode()).isEqualTo(429);
        }
    }

    /** AC4: logout invalidates the session, so the old session cookie no longer works. */
    @Nested
    class Logout {

        @Test
        void logoutInvalidatesSessionAndOldCookieIsRejected() throws Exception {
            AppUser user = testUsers.create("Test Gardener", Role.GARDENER);
            browser.login(user.getEmail(), TestUsers.PASSWORD);
            String oldSession = browser.cookie(SESSION_COOKIE);

            HttpResponse<String> logout = browser.post("/api/v1/auth/logout", "");

            assertThat(logout.statusCode()).isEqualTo(204);
            assertThat(browser.cookie(SESSION_COOKIE)).isNull();
            assertThat(browser.get("/api/v1/auth/me").statusCode()).isEqualTo(401);

            // Someone who kept a copy of the cookie cannot use it either.
            browser.setCookie(SESSION_COOKIE, oldSession);
            assertThat(browser.get("/api/v1/auth/me").statusCode()).isEqualTo(401);
            assertThat(browser.get("/api/v1/anything").statusCode()).isEqualTo(401);
        }

        @Test
        void canLogInAgainRightAfterLoggingOut() throws Exception {
            AppUser user = testUsers.create("Test Gardener", Role.GARDENER);
            browser.login(user.getEmail(), TestUsers.PASSWORD);
            browser.post("/api/v1/auth/logout", "");

            HttpResponse<String> login = browser.post("/api/v1/auth/login", loginJson(user.getEmail(), TestUsers.PASSWORD));

            assertThat(login.statusCode()).isEqualTo(200);
        }

        @Test
        void meWithoutSessionIsRejected() throws Exception {
            assertThat(browser.get("/api/v1/auth/me").statusCode()).isEqualTo(401);
        }
    }

    /** AC5: state-changing requests without a valid CSRF token are rejected. */
    @Nested
    class Csrf {

        @Test
        void firstResponseSetsTheCsrfCookieForTheWebApp() throws Exception {
            HttpResponse<String> response = browser.get("/api/v1/auth/me");

            String csrfCookie = response.headers().allValues("Set-Cookie").stream()
                    .filter(header -> header.startsWith(BrowserSession.CSRF_COOKIE + "="))
                    .findFirst()
                    .orElseThrow();
            assertThat(csrfCookie).doesNotContain("HttpOnly").contains("SameSite=Lax");
        }

        @Test
        void loginWithoutCsrfTokenIsRejected() throws Exception {
            AppUser user = testUsers.create("Test Gardener", Role.GARDENER);
            browser.get("/api/v1/auth/me");

            HttpResponse<String> response = browser.postWithCsrfHeader(
                    "/api/v1/auth/login", loginJson(user.getEmail(), TestUsers.PASSWORD), null);

            assertThat(response.statusCode()).isEqualTo(403);
            assertThat(browser.cookie(SESSION_COOKIE)).isNull();
        }

        @Test
        void loginWithWrongCsrfTokenIsRejected() throws Exception {
            AppUser user = testUsers.create("Test Gardener", Role.GARDENER);
            browser.get("/api/v1/auth/me");

            HttpResponse<String> response = browser.postWithCsrfHeader(
                    "/api/v1/auth/login", loginJson(user.getEmail(), TestUsers.PASSWORD), "forged-token");

            assertThat(response.statusCode()).isEqualTo(403);
        }

        @Test
        void logoutWithoutCsrfTokenIsRejectedAndSessionSurvives() throws Exception {
            AppUser user = testUsers.create("Test Gardener", Role.GARDENER);
            browser.login(user.getEmail(), TestUsers.PASSWORD);

            HttpResponse<String> response = browser.postWithCsrfHeader("/api/v1/auth/logout", "", null);

            assertThat(response.statusCode()).isEqualTo(403);
            assertThat(browser.get("/api/v1/auth/me").statusCode()).isEqualTo(200);
        }

        @Test
        void csrfTokenIsReplacedAtLogin() throws Exception {
            AppUser user = testUsers.create("Test Gardener", Role.GARDENER);
            browser.get("/api/v1/auth/me");
            String tokenBefore = browser.cookie(BrowserSession.CSRF_COOKIE);

            browser.post("/api/v1/auth/login", loginJson(user.getEmail(), TestUsers.PASSWORD));

            assertThat(browser.cookie(BrowserSession.CSRF_COOKIE)).isNotNull().isNotEqualTo(tokenBefore);
        }
    }

    private static String unusedEmail() {
        return "nobody-" + UUID.randomUUID() + "@example.com";
    }
}
