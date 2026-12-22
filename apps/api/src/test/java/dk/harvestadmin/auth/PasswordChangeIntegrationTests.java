package dk.harvestadmin.auth;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * US-AU-03 AC2 (the user's side): a user with a temporary password must choose a new one before
 * they can continue. US-AU-05: a user changes the password they chose themselves. Against the running
 * application and a real PostgreSQL database.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class PasswordChangeIntegrationTests {

    private static final String ME = "/api/v1/auth/me";
    private static final String PASSWORD = "/api/v1/auth/password";
    private static final String USERS = "/api/v1/users";

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private JdbcClient jdbc;

    private AppUser user;

    /** An administrator with a temporary password: the role that can do most is the best test. */
    @BeforeEach
    void createUserWithTemporaryPassword() {
        user = testUsers.create("Test Admin", Role.ADMIN);
        testUsers.requirePasswordChange(user);
    }

    @Test
    void userWithTemporaryPasswordIsToldToChooseANewOneAtLogin() throws Exception {
        HttpResponse<String> login = new BrowserSession(port).login(user.getEmail(), TestUsers.PASSWORD);

        assertThat(login.statusCode()).isEqualTo(200);
        assertThat(login.body()).contains("\"roles\":[\"ADMIN\"]").contains("\"mustChangePassword\":true");
    }

    @Test
    void userWithTemporaryPasswordIsRejectedEverywhereUntilPasswordIsChanged() throws Exception {
        BrowserSession browser = loggedIn(TestUsers.PASSWORD);

        assertThat(browser.get(ME).statusCode()).isEqualTo(200);
        assertThat(browser.get(USERS).statusCode()).isEqualTo(403);
        assertThat(browser.put(USERS + "/" + user.getId() + "/roles", "{\"roles\":[\"GARDENER\",\"ADMIN\"]}")
                        .statusCode())
                .isEqualTo(403);
        // Endpoints that do not exist yet are closed too, so a new endpoint cannot forget the rule.
        assertThat(browser.get("/api/v1/not-yet-built").statusCode()).isEqualTo(403);
    }

    @Test
    void userWithTemporaryPasswordCanContinueAfterChoosingNewPassword() throws Exception {
        BrowserSession browser = loggedIn(TestUsers.PASSWORD);
        String sessionBefore = browser.cookie(SecurityConfig.SESSION_COOKIE);

        HttpResponse<String> changed = browser.put(PASSWORD, changeJson(TestUsers.PASSWORD, "my-own-password"));

        assertThat(changed.statusCode()).isEqualTo(200);
        assertThat(changed.body()).contains("\"mustChangePassword\":false");
        // Same browser, no new login: the session continues under a new id with the roles in effect.
        assertThat(browser.cookie(SecurityConfig.SESSION_COOKIE)).isNotNull().isNotEqualTo(sessionBefore);
        assertThat(browser.get(USERS).statusCode()).isEqualTo(200);
        assertThat(browser.get(ME).body()).contains("\"mustChangePassword\":false");
        assertThat(mustChangePasswordInDatabase()).isFalse();
    }

    @Test
    void afterChoosingNewPasswordOnlyTheNewPasswordWorks() throws Exception {
        loggedIn(TestUsers.PASSWORD).put(PASSWORD, changeJson(TestUsers.PASSWORD, "my-own-password"));

        assertThat(new BrowserSession(port).login(user.getEmail(), TestUsers.PASSWORD).statusCode())
                .isEqualTo(401);
        HttpResponse<String> withNew = new BrowserSession(port).login(user.getEmail(), "my-own-password");
        assertThat(withNew.statusCode()).isEqualTo(200);
        assertThat(withNew.body()).contains("\"mustChangePassword\":false");
    }

    @Test
    void choosingNewPasswordEndsSessionsOnOtherDevices() throws Exception {
        BrowserSession phone = loggedIn(TestUsers.PASSWORD);
        BrowserSession tablet = loggedIn(TestUsers.PASSWORD);

        tablet.put(PASSWORD, changeJson(TestUsers.PASSWORD, "my-own-password"));

        assertThat(phone.get(ME).statusCode()).isEqualTo(401);
        assertThat(tablet.get(ME).statusCode()).isEqualTo(200);
    }

    @Test
    void changePasswordRequiresTheCorrectCurrentPassword() throws Exception {
        BrowserSession browser = loggedIn(TestUsers.PASSWORD);

        HttpResponse<String> changed = browser.put(PASSWORD, changeJson("wrong-password", "my-own-password"));

        assertThat(changed.statusCode()).isEqualTo(422);
        assertThat(changed.body()).contains("The current password is wrong");
        assertThat(mustChangePasswordInDatabase()).isTrue();
        assertThat(browser.get(USERS).statusCode()).isEqualTo(403);
    }

    @Test
    void newPasswordEqualToTheTemporaryOneIsRejected() throws Exception {
        HttpResponse<String> changed =
                loggedIn(TestUsers.PASSWORD).put(PASSWORD, changeJson(TestUsers.PASSWORD, TestUsers.PASSWORD));

        assertThat(changed.statusCode()).isEqualTo(400);
        assertThat(changed.body()).contains("The new password must differ from the current one");
        assertThat(mustChangePasswordInDatabase()).isTrue();
    }

    @Test
    void tooShortNewPasswordIsRejected() throws Exception {
        HttpResponse<String> changed = loggedIn(TestUsers.PASSWORD).put(PASSWORD, changeJson(TestUsers.PASSWORD, "short"));

        assertThat(changed.statusCode()).isEqualTo(400);
        assertThat(mustChangePasswordInDatabase()).isTrue();
    }

    @Test
    void repeatedWrongCurrentPasswordsAreBlockedLikeFailedLogins() throws Exception {
        BrowserSession browser = loggedIn(TestUsers.PASSWORD);
        for (int i = 0; i < LoginAttemptLimiter.MAX_FAILED_ATTEMPTS; i++) {
            browser.put(PASSWORD, changeJson("wrong-password", "my-own-password"));
        }

        HttpResponse<String> changed = browser.put(PASSWORD, changeJson(TestUsers.PASSWORD, "my-own-password"));

        assertThat(changed.statusCode()).isEqualTo(429);
        assertThat(changed.headers().firstValue("Retry-After")).isPresent();
    }

    @Test
    void anonymousCannotChangePassword() throws Exception {
        BrowserSession anonymous = new BrowserSession(port);
        anonymous.get(ME);

        assertThat(anonymous.put(PASSWORD, changeJson(TestUsers.PASSWORD, "my-own-password")).statusCode())
                .isEqualTo(401);
    }

    /** AC1 and AC2 together: from the administrator's reset to the user working again. */
    @Test
    void forgottenPasswordFlowFromResetToOwnPassword() throws Exception {
        AppUser admin = testUsers.createIn(user.getOrganisationId(), "Other Admin", Role.ADMIN);
        AppUser gardener = testUsers.createIn(user.getOrganisationId(), "Gardener", Role.GARDENER);
        BrowserSession adminBrowser = new BrowserSession(port);
        adminBrowser.login(admin.getEmail(), TestUsers.PASSWORD);
        BrowserSession forgottenTablet = new BrowserSession(port);
        forgottenTablet.login(gardener.getEmail(), TestUsers.PASSWORD);

        adminBrowser.put(USERS + "/" + gardener.getId() + "/password", "{\"temporaryPassword\":\"temporary-pw\"}");

        assertThat(forgottenTablet.get(ME).statusCode()).isEqualTo(401);
        BrowserSession gardenerBrowser = new BrowserSession(port);
        assertThat(gardenerBrowser.login(gardener.getEmail(), "temporary-pw").body())
                .contains("\"mustChangePassword\":true");
        assertThat(gardenerBrowser.put(PASSWORD, changeJson("temporary-pw", "gardeners-own")).statusCode())
                .isEqualTo(200);
        assertThat(gardenerBrowser.get(ME).body()).contains("\"mustChangePassword\":false");
    }

    /**
     * US-AU-05 AC1 and AC2: a user who already chose their own password changes it. A kitchen user,
     * because they have the fewest rights and may still do this.
     */
    @Test
    void userChangesTheirOwnPasswordAndIsLoggedOutOnOtherDevicesOnly() throws Exception {
        AppUser kitchen = testUsers.createIn(user.getOrganisationId(), "Kitchen", Role.KITCHEN);
        BrowserSession phone = new BrowserSession(port);
        phone.login(kitchen.getEmail(), TestUsers.PASSWORD);
        BrowserSession tablet = new BrowserSession(port);
        tablet.login(kitchen.getEmail(), TestUsers.PASSWORD);

        HttpResponse<String> changed = tablet.put(PASSWORD, changeJson(TestUsers.PASSWORD, "my-new-password"));

        assertThat(changed.statusCode()).isEqualTo(200);
        assertThat(phone.get(ME).statusCode()).isEqualTo(401);
        assertThat(tablet.get(ME).body()).contains("\"roles\":[\"KITCHEN\"]");
        assertThat(new BrowserSession(port)
                        .login(kitchen.getEmail(), TestUsers.PASSWORD)
                        .statusCode())
                .isEqualTo(401);
        assertThat(new BrowserSession(port)
                        .login(kitchen.getEmail(), "my-new-password")
                        .statusCode())
                .isEqualTo(200);
    }

    /** US-AU-05 AC3: guesses on a logged-in device block the login page too, and change nothing. */
    @Test
    void wrongCurrentPasswordsCountAsFailedLogins() throws Exception {
        AppUser gardener = testUsers.createIn(user.getOrganisationId(), "Gardener", Role.GARDENER);
        BrowserSession browser = new BrowserSession(port);
        browser.login(gardener.getEmail(), TestUsers.PASSWORD);

        for (int i = 0; i < LoginAttemptLimiter.MAX_FAILED_ATTEMPTS; i++) {
            assertThat(browser.put(PASSWORD, changeJson("wrong-password", "my-new-password"))
                            .statusCode())
                    .isEqualTo(422);
        }

        assertThat(new BrowserSession(port)
                        .login(gardener.getEmail(), TestUsers.PASSWORD)
                        .statusCode())
                .isEqualTo(429);
        assertThat(browser.get(ME).statusCode()).isEqualTo(200);
    }

    private BrowserSession loggedIn(String password) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), password).statusCode()).isEqualTo(200);
        return browser;
    }

    private boolean mustChangePasswordInDatabase() {
        return jdbc.sql("SELECT must_change_password FROM app_user WHERE id = ?")
                .param(user.getId())
                .query(Boolean.class)
                .single();
    }

    private static String changeJson(String currentPassword, String newPassword) {
        return "{\"currentPassword\":\"" + currentPassword + "\",\"newPassword\":\"" + newPassword + "\"}";
    }
}
