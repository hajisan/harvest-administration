package dk.harvestadmin.users;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.session.SessionInformation;
import org.springframework.security.core.session.SessionRegistry;

/**
 * US-AU-02, US-AU-03 (the administrator's side) and US-MD-02 AC4 (linking a kitchen user to a customer) against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class UserIntegrationTests {

    private static final String USERS = "/api/v1/users";

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private SessionRegistry sessionRegistry;

    private AppUser admin;
    private BrowserSession adminBrowser;

    @BeforeEach
    void logInAsAdmin() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
    }

    /** AC1: a created user can log in and has the permissions of all their roles. */
    @Nested
    class CreateUser {

        @Test
        void adminCreatesUserWithGardenerAndAdminRolesWhoCanLogInWithBothRoles() throws Exception {
            String email = uniqueEmail();

            HttpResponse<String> created = adminBrowser.post(
                    USERS, createJson("New Gardener", email, "temporary-pw", "\"GARDENER\",\"ADMIN\""));

            assertThat(created.statusCode()).isEqualTo(201);
            assertThat(created.body())
                    .contains("\"roles\":[\"GARDENER\",\"ADMIN\"]")
                    .contains("\"active\":true")
                    .doesNotContain("temporary-pw")
                    .doesNotContain("password");

            BrowserSession newUser = new BrowserSession(port);
            assertThat(newUser.login(email, "temporary-pw").statusCode()).isEqualTo(200);
            assertThat(newUser.get("/api/v1/auth/me").body()).contains("\"roles\":[\"GARDENER\",\"ADMIN\"]");
            // The temporary password must be replaced before the roles take effect (US-AU-03).
            assertThat(newUser.put("/api/v1/auth/password", changePasswordJson("temporary-pw", "own-password"))
                            .statusCode())
                    .isEqualTo(200);
            // ADMIN permission: the new user can use user administration themselves.
            assertThat(newUser.get(USERS).statusCode()).isEqualTo(200);
        }

        @Test
        void createdUserBelongsToTheAdminsOrganisationAndMustChangePassword() throws Exception {
            String email = uniqueEmail();

            adminBrowser.post(USERS, createJson("New Kitchen", email, "temporary-pw", "\"KITCHEN\""));

            StoredUser stored = jdbc.sql(
                            "SELECT organisation_id, must_change_password, password_hash FROM app_user WHERE email = ?")
                    .param(email)
                    .query(StoredUser.class)
                    .single();
            assertThat(stored.organisationId()).isEqualTo(admin.getOrganisationId());
            assertThat(stored.mustChangePassword()).isTrue();
            assertThat(stored.passwordHash()).startsWith("{bcrypt}").doesNotContain("temporary-pw");
        }

        @Test
        void listShowsUsersOfTheAdminsOrganisation() throws Exception {
            AppUser colleague = testUsers.createIn(admin.getOrganisationId(), "Test Colleague", Role.GARDENER);

            HttpResponse<String> list = adminBrowser.get(USERS);

            assertThat(list.statusCode()).isEqualTo(200);
            assertThat(list.body()).contains(colleague.getEmail()).contains(admin.getEmail());
        }

        @Test
        void userWithoutRolesIsRejected() throws Exception {
            HttpResponse<String> created = adminBrowser.post(USERS, createJson("No Role", uniqueEmail(), "temporary-pw", ""));

            assertThat(created.statusCode()).isEqualTo(400);
        }

        @Test
        void tooShortTemporaryPasswordIsRejected() throws Exception {
            HttpResponse<String> created =
                    adminBrowser.post(USERS, createJson("Short", uniqueEmail(), "short", "\"KITCHEN\""));

            assertThat(created.statusCode()).isEqualTo(400);
        }

        @Test
        void invalidEmailIsRejected() throws Exception {
            HttpResponse<String> created =
                    adminBrowser.post(USERS, createJson("Bad Email", "not-an-email", "temporary-pw", "\"KITCHEN\""));

            assertThat(created.statusCode()).isEqualTo(400);
        }
    }

    /** AC3: only administrators may create users or change roles. */
    @Nested
    class OnlyAdmins {

        @Test
        void gardenerCannotCreateUser() throws Exception {
            BrowserSession gardener = loggedIn(testUsers.create("Test Gardener", Role.GARDENER));

            HttpResponse<String> created =
                    gardener.post(USERS, createJson("Sneaky", uniqueEmail(), "temporary-pw", "\"ADMIN\""));

            assertThat(created.statusCode()).isEqualTo(403);
        }

        @Test
        void kitchenCannotChangeRoles() throws Exception {
            AppUser kitchenUser = testUsers.create("Test Kitchen", Role.KITCHEN);
            BrowserSession kitchen = loggedIn(kitchenUser);

            HttpResponse<String> changed = kitchen.put(rolesPath(kitchenUser), rolesJson("\"ADMIN\""));

            assertThat(changed.statusCode()).isEqualTo(403);
            assertThat(rolesInDatabase(kitchenUser)).containsExactly("KITCHEN");
        }

        @Test
        void nonAdminCannotDeactivateUser() throws Exception {
            AppUser gardenerUser = testUsers.create("Test Gardener", Role.GARDENER);
            AppUser colleague = testUsers.createIn(gardenerUser.getOrganisationId(), "Colleague", Role.GARDENER);
            BrowserSession gardener = loggedIn(gardenerUser);

            HttpResponse<String> changed = gardener.put(activePath(colleague), "{\"active\":false}");

            assertThat(changed.statusCode()).isEqualTo(403);
            assertThat(activeInDatabase(colleague)).isTrue();
        }

        @Test
        void nonAdminCannotListUsers() throws Exception {
            BrowserSession kitchen = loggedIn(testUsers.create("Test Kitchen", Role.KITCHEN));

            assertThat(kitchen.get(USERS).statusCode()).isEqualTo(403);
        }

        @Test
        void anonymousCannotListUsers() throws Exception {
            assertThat(new BrowserSession(port).get(USERS).statusCode()).isEqualTo(401);
        }

        @Test
        void adminCanChangeRoles() throws Exception {
            AppUser colleague = testUsers.createIn(admin.getOrganisationId(), "Colleague", Role.KITCHEN);

            HttpResponse<String> changed = adminBrowser.put(rolesPath(colleague), rolesJson("\"GARDENER\""));

            assertThat(changed.statusCode()).isEqualTo(200);
            assertThat(rolesInDatabase(colleague)).containsExactly("GARDENER");
        }

        @Test
        void adminCannotRemoveOwnAdminRole() throws Exception {
            HttpResponse<String> changed = adminBrowser.put(rolesPath(admin), rolesJson("\"GARDENER\""));

            assertThat(changed.statusCode()).isEqualTo(409);
            assertThat(changed.body()).contains("You cannot remove your own admin role");
            assertThat(rolesInDatabase(admin)).containsExactly("ADMIN");
        }
    }

    /** AC4: an e-mail can only be used by one user. */
    @Nested
    class DuplicateEmail {

        @Test
        void duplicateEmailIsRejectedWithClearMessage() throws Exception {
            AppUser existing = testUsers.create("Existing", Role.GARDENER);

            HttpResponse<String> created = adminBrowser.post(
                    USERS, createJson("Copy", existing.getEmail().toUpperCase(), "temporary-pw", "\"KITCHEN\""));

            assertThat(created.statusCode()).isEqualTo(409);
            assertThat(created.body()).contains("A user with this e-mail already exists");
            assertThat(jdbc.sql("SELECT count(*) FROM app_user WHERE lower(email) = ?")
                            .param(existing.getEmail())
                            .query(Integer.class)
                            .single())
                    .isEqualTo(1);
        }
    }

    /** AC5: a deactivated user cannot log in, but is kept with their history. */
    @Nested
    class Deactivate {

        @Test
        void deactivatedUserCannotLogInButIsKept() throws Exception {
            AppUser leaver = testUsers.createIn(admin.getOrganisationId(), "Leaver", Role.GARDENER);

            HttpResponse<String> changed = adminBrowser.put(activePath(leaver), "{\"active\":false}");

            assertThat(changed.statusCode()).isEqualTo(200);
            assertThat(changed.body()).contains("\"active\":false");
            assertThat(new BrowserSession(port).login(leaver.getEmail(), TestUsers.PASSWORD).statusCode())
                    .isEqualTo(401);
            assertThat(adminBrowser.get(USERS).body()).contains(leaver.getEmail());
        }

        @Test
        void reactivatedUserCanLogInAgain() throws Exception {
            AppUser returning = testUsers.createIn(admin.getOrganisationId(), "Returning", Role.GARDENER);
            adminBrowser.put(activePath(returning), "{\"active\":false}");

            adminBrowser.put(activePath(returning), "{\"active\":true}");

            assertThat(new BrowserSession(port).login(returning.getEmail(), TestUsers.PASSWORD).statusCode())
                    .isEqualTo(200);
        }

        @Test
        void adminCannotDeactivateThemselves() throws Exception {
            HttpResponse<String> changed = adminBrowser.put(activePath(admin), "{\"active\":false}");

            assertThat(changed.statusCode()).isEqualTo(409);
            assertThat(changed.body()).contains("You cannot deactivate yourself");
            assertThat(activeInDatabase(admin)).isTrue();
        }
    }

    /**
     * Deactivation and role changes end the user's sessions on every device, so roles and status
     * from an old login cannot be used any longer.
     */
    @Nested
    class EndedSessions {

        @Test
        void loginRegistersTheSessionUnderTheUser() throws Exception {
            AppUser gardener = testUsers.createIn(admin.getOrganisationId(), "Gardener", Role.GARDENER);

            loggedIn(gardener);
            loggedIn(gardener);

            assertThat(sessionsOf(gardener)).hasSize(2).noneMatch(SessionInformation::isExpired);
        }

        @Test
        void deactivationEndsTheUsersActiveSessions() throws Exception {
            AppUser leaver = testUsers.createIn(admin.getOrganisationId(), "Leaver", Role.GARDENER);
            BrowserSession phone = loggedIn(leaver);
            BrowserSession tablet = loggedIn(leaver);

            adminBrowser.put(activePath(leaver), "{\"active\":false}");

            assertThat(sessionsOf(leaver)).hasSize(2).allMatch(SessionInformation::isExpired);
            assertEndedSession(phone);
            assertEndedSession(tablet);
            assertThat(sessionsOf(leaver)).isEmpty();
        }

        @Test
        void roleChangeEndsTheUsersActiveSessions() throws Exception {
            AppUser kitchenUser = testUsers.createIn(admin.getOrganisationId(), "Kitchen", Role.KITCHEN);
            BrowserSession kitchen = loggedIn(kitchenUser);

            adminBrowser.put(rolesPath(kitchenUser), rolesJson("\"GARDENER\""));

            assertThat(sessionsOf(kitchenUser)).singleElement().matches(SessionInformation::isExpired);
            assertEndedSession(kitchen);
            BrowserSession again = loggedIn(kitchenUser);
            assertThat(again.get("/api/v1/auth/me").body()).contains("\"roles\":[\"GARDENER\"]");
        }

        @Test
        void adminChangingOwnRolesIsLoggedOut() throws Exception {
            adminBrowser.put(rolesPath(admin), rolesJson("\"GARDENER\",\"ADMIN\""));

            assertEndedSession(adminBrowser);
        }

        @Test
        void otherUsersKeepTheirSessions() throws Exception {
            AppUser leaver = testUsers.createIn(admin.getOrganisationId(), "Leaver", Role.GARDENER);
            BrowserSession colleague =
                    loggedIn(testUsers.createIn(admin.getOrganisationId(), "Colleague", Role.GARDENER));

            adminBrowser.put(activePath(leaver), "{\"active\":false}");

            assertThat(colleague.get("/api/v1/auth/me").statusCode()).isEqualTo(200);
            assertThat(adminBrowser.get(USERS).statusCode()).isEqualTo(200);
        }

        /** An ended session gets the same empty 401 as no session, and its cookie is deleted. */
        private void assertEndedSession(BrowserSession browser) throws Exception {
            HttpResponse<String> me = browser.get("/api/v1/auth/me");
            assertThat(me.statusCode()).isEqualTo(401);
            assertThat(me.body()).isEmpty();
            assertThat(browser.cookie(BrowserSession.SESSION_COOKIE)).isNull();
        }

        private List<SessionInformation> sessionsOf(AppUser user) {
            return sessionRegistry.getAllPrincipals().stream()
                    .filter(principal -> ((AuthenticatedUser) principal).id().equals(user.getId()))
                    .flatMap(principal -> sessionRegistry.getAllSessions(principal, true).stream())
                    .toList();
        }
    }

    /** US-AU-03: an administrator sets a new temporary password for a user who has forgotten theirs. */
    @Nested
    class ResetPassword {

        /** AC1. */
        @Test
        void resetPasswordMakesTheOldPasswordStopWorking() throws Exception {
            AppUser forgetful = testUsers.createIn(admin.getOrganisationId(), "Forgetful", Role.GARDENER);

            HttpResponse<String> reset = adminBrowser.put(passwordPath(forgetful), resetJson("new-temporary"));

            assertThat(reset.statusCode()).isEqualTo(200);
            assertThat(reset.body()).contains("\"mustChangePassword\":true");
            assertThat(new BrowserSession(port).login(forgetful.getEmail(), TestUsers.PASSWORD).statusCode())
                    .isEqualTo(401);
            HttpResponse<String> withNew = new BrowserSession(port).login(forgetful.getEmail(), "new-temporary");
            assertThat(withNew.statusCode()).isEqualTo(200);
            assertThat(withNew.body()).contains("\"mustChangePassword\":true");
        }

        /** AC1. */
        @Test
        void resetPasswordEndsTheUsersActiveSessions() throws Exception {
            AppUser forgetful = testUsers.createIn(admin.getOrganisationId(), "Forgetful", Role.GARDENER);
            BrowserSession phone = loggedIn(forgetful);
            BrowserSession tablet = loggedIn(forgetful);

            adminBrowser.put(passwordPath(forgetful), resetJson("new-temporary"));

            assertThat(phone.get("/api/v1/auth/me").statusCode()).isEqualTo(401);
            assertThat(tablet.get("/api/v1/auth/me").statusCode()).isEqualTo(401);
            assertThat(adminBrowser.get(USERS).statusCode()).isEqualTo(200);
        }

        /** AC3. */
        @Test
        void resetPasswordStoresOnlyAHashAndNeverReturnsIt() throws Exception {
            AppUser forgetful = testUsers.createIn(admin.getOrganisationId(), "Forgetful", Role.GARDENER);

            HttpResponse<String> reset = adminBrowser.put(passwordPath(forgetful), resetJson("new-temporary"));

            String hash = passwordHashInDatabase(forgetful);
            assertThat(hash).startsWith("{bcrypt}").doesNotContain("new-temporary");
            assertThat(reset.body())
                    .doesNotContain("new-temporary")
                    .doesNotContain(hash)
                    .doesNotContain("password\"");
            assertThat(adminBrowser.get(USERS).body()).doesNotContain("new-temporary").doesNotContain(hash);
        }

        @Test
        void nonAdminCannotResetPasswords() throws Exception {
            AppUser gardenerUser = testUsers.createIn(admin.getOrganisationId(), "Gardener", Role.GARDENER);
            AppUser colleague = testUsers.createIn(admin.getOrganisationId(), "Colleague", Role.GARDENER);
            String hashBefore = passwordHashInDatabase(colleague);

            HttpResponse<String> reset = loggedIn(gardenerUser).put(passwordPath(colleague), resetJson("hijacked-pw"));

            assertThat(reset.statusCode()).isEqualTo(403);
            assertThat(passwordHashInDatabase(colleague)).isEqualTo(hashBefore);
        }

        @Test
        void adminCannotResetOwnPassword() throws Exception {
            HttpResponse<String> reset = adminBrowser.put(passwordPath(admin), resetJson("new-temporary"));

            assertThat(reset.statusCode()).isEqualTo(409);
            assertThat(reset.body()).contains("You cannot reset your own password");
            assertThat(adminBrowser.get(USERS).statusCode()).isEqualTo(200);
        }

        @Test
        void tooShortTemporaryPasswordIsRejected() throws Exception {
            AppUser forgetful = testUsers.createIn(admin.getOrganisationId(), "Forgetful", Role.GARDENER);

            assertThat(adminBrowser.put(passwordPath(forgetful), resetJson("short")).statusCode())
                    .isEqualTo(400);
        }
    }

    /** US-MD-02 AC4: an administrator links a KITCHEN user to the customer they order for. */
    @Nested
    class CustomerLink {

        @Test
        void adminLinksKitchenUserToCustomer() throws Exception {
            AppUser kitchen = colleague(Role.KITCHEN);
            String restaurantA = customer(adminBrowser, "Restaurant A");

            HttpResponse<String> linked = adminBrowser.put(customerPath(kitchen), customerIdJson(restaurantA));

            assertThat(linked.statusCode()).isEqualTo(200);
            assertThat(linked.body()).contains("\"customerId\":\"" + restaurantA + "\"");
            assertThat(customerIdInDatabase(kitchen)).isEqualTo(UUID.fromString(restaurantA));
            assertThat(adminBrowser.get(USERS).body()).contains("\"customerId\":\"" + restaurantA + "\"");
        }

        @Test
        void onlyKitchenUsersCanBeLinkedToCustomer() throws Exception {
            String restaurantA = customer(adminBrowser, "Restaurant A");

            for (Role role : List.of(Role.GARDENER, Role.ADMIN)) {
                AppUser notKitchen = colleague(role);
                assertThat(adminBrowser.put(customerPath(notKitchen), customerIdJson(restaurantA)).statusCode())
                        .as(role.name())
                        .isEqualTo(409);
                assertThat(customerIdInDatabase(notKitchen)).as(role.name()).isNull();
            }
        }

        @Test
        void linkIsRemovedWithoutCustomer() throws Exception {
            AppUser kitchen = colleague(Role.KITCHEN);
            adminBrowser.put(customerPath(kitchen), customerIdJson(customer(adminBrowser, "Restaurant A")));

            HttpResponse<String> unlinked = adminBrowser.put(customerPath(kitchen), "{\"customerId\":null}");

            assertThat(unlinked.statusCode()).isEqualTo(200);
            assertThat(unlinked.body()).doesNotContain("customerId");
            assertThat(customerIdInDatabase(kitchen)).isNull();
        }

        @Test
        void removingKitchenRoleClearsCustomerLink() throws Exception {
            AppUser kitchen = colleague(Role.KITCHEN);
            adminBrowser.put(customerPath(kitchen), customerIdJson(customer(adminBrowser, "Restaurant A")));

            assertThat(adminBrowser.put(rolesPath(kitchen), rolesJson("\"GARDENER\"")).statusCode())
                    .isEqualTo(200);

            assertThat(customerIdInDatabase(kitchen)).isNull();
        }

        @Test
        void archivedCustomerCannotBeLinked() throws Exception {
            AppUser kitchen = colleague(Role.KITCHEN);
            String restaurantB = customer(adminBrowser, "Restaurant B");
            adminBrowser.post("/api/v1/customers/" + restaurantB + "/archive", "");

            assertThat(adminBrowser.put(customerPath(kitchen), customerIdJson(restaurantB)).statusCode())
                    .isEqualTo(409);
            assertThat(customerIdInDatabase(kitchen)).isNull();
        }

        @Test
        void linkToCustomerInOtherOrganisationIsNotFound() throws Exception {
            AppUser kitchen = colleague(Role.KITCHEN);
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String otherFarmsCustomer = customer(otherAdmin, "Other restaurant");

            assertThat(adminBrowser.put(customerPath(kitchen), customerIdJson(otherFarmsCustomer)).statusCode())
                    .isEqualTo(404);
            assertThat(customerIdInDatabase(kitchen)).isNull();
        }

        @Test
        void kitchenUserInOtherOrganisationCannotBeLinked() throws Exception {
            AppUser otherFarmsKitchen = testUsers.create("Other Kitchen", Role.KITCHEN);

            assertThat(adminBrowser
                            .put(customerPath(otherFarmsKitchen), customerIdJson(customer(adminBrowser, "Restaurant A")))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(customerIdInDatabase(otherFarmsKitchen)).isNull();
        }

        @Test
        void nonAdminCannotLinkUsers() throws Exception {
            AppUser kitchen = colleague(Role.KITCHEN);
            String restaurantA = customer(adminBrowser, "Restaurant A");

            for (Role role : List.of(Role.GARDENER, Role.KITCHEN)) {
                assertThat(loggedIn(colleague(role))
                                .put(customerPath(kitchen), customerIdJson(restaurantA))
                                .statusCode())
                        .as(role.name())
                        .isEqualTo(403);
            }
            assertThat(customerIdInDatabase(kitchen)).isNull();
        }

        private AppUser colleague(Role role) {
            return testUsers.createIn(admin.getOrganisationId(), "Test Colleague", role);
        }

        private String customer(BrowserSession browser, String name) throws Exception {
            HttpResponse<String> created =
                    browser.post("/api/v1/customers", "{\"name\":\"" + name + "\",\"invoiced\":true}");
            assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
            String body = created.body();
            int start = body.indexOf("\"id\":\"") + 6;
            return body.substring(start, body.indexOf('"', start));
        }

        private UUID customerIdInDatabase(AppUser user) {
            // A row with NULL, not a missing row: single() would reject the null value.
            return (UUID) jdbc.sql("SELECT customer_id FROM app_user WHERE id = ?")
                    .param(user.getId())
                    .query()
                    .singleRow()
                    .get("customer_id");
        }

        private static String customerPath(AppUser user) {
            return USERS + "/" + user.getId() + "/customer";
        }

        private static String customerIdJson(String customerId) {
            return "{\"customerId\":\"" + customerId + "\"}";
        }
    }

    /** ADR-0005: an administrator only sees and changes users in their own organisation. */
    @Nested
    class OrganisationScope {

        @Test
        void adminCannotSeeOrChangeUsersInAnotherOrganisation() throws Exception {
            AppUser otherFarmsUser = testUsers.create("Other Farm Gardener", Role.GARDENER);

            assertThat(adminBrowser.get(USERS).body()).doesNotContain(otherFarmsUser.getEmail());
            assertThat(adminBrowser.put(activePath(otherFarmsUser), "{\"active\":false}").statusCode())
                    .isEqualTo(404);
            assertThat(adminBrowser.put(rolesPath(otherFarmsUser), rolesJson("\"ADMIN\"")).statusCode())
                    .isEqualTo(404);
            assertThat(adminBrowser.put(passwordPath(otherFarmsUser), resetJson("new-temporary")).statusCode())
                    .isEqualTo(404);
            assertThat(new BrowserSession(port).login(otherFarmsUser.getEmail(), TestUsers.PASSWORD).statusCode())
                    .isEqualTo(200);
            assertThat(activeInDatabase(otherFarmsUser)).isTrue();
            assertThat(rolesInDatabase(otherFarmsUser)).containsExactly("GARDENER");
        }
    }

    private record StoredUser(UUID organisationId, boolean mustChangePassword, String passwordHash) {}

    private BrowserSession loggedIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }

    private static String createJson(String name, String email, String password, String roles) {
        return "{\"name\":\"" + name + "\",\"email\":\"" + email + "\",\"temporaryPassword\":\"" + password
                + "\",\"roles\":[" + roles + "]}";
    }

    private static String rolesJson(String roles) {
        return "{\"roles\":[" + roles + "]}";
    }

    private static String rolesPath(AppUser user) {
        return USERS + "/" + user.getId() + "/roles";
    }

    private static String activePath(AppUser user) {
        return USERS + "/" + user.getId() + "/active";
    }

    private static String passwordPath(AppUser user) {
        return USERS + "/" + user.getId() + "/password";
    }

    private static String resetJson(String temporaryPassword) {
        return "{\"temporaryPassword\":\"" + temporaryPassword + "\"}";
    }

    private static String changePasswordJson(String currentPassword, String newPassword) {
        return "{\"currentPassword\":\"" + currentPassword + "\",\"newPassword\":\"" + newPassword + "\"}";
    }

    private String passwordHashInDatabase(AppUser user) {
        return jdbc.sql("SELECT password_hash FROM app_user WHERE id = ?")
                .param(user.getId())
                .query(String.class)
                .single();
    }

    private static String uniqueEmail() {
        return "new-" + UUID.randomUUID() + "@example.com";
    }

    private List<String> rolesInDatabase(AppUser user) {
        return jdbc.sql("SELECT role FROM user_role WHERE user_id = ? ORDER BY role")
                .param(user.getId())
                .query(String.class)
                .list();
    }

    private boolean activeInDatabase(AppUser user) {
        return jdbc.sql("SELECT active FROM app_user WHERE id = ?")
                .param(user.getId())
                .query(Boolean.class)
                .single();
    }
}
