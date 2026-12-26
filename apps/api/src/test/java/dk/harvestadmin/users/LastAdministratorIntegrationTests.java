package dk.harvestadmin.users;

import static dk.harvestadmin.OverlappingChanges.signedIn;
import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.OverlappingChanges;
import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * #91: the organisation keeps at least one administrator who can act, also when two administrators
 * remove each other at the same moment. Against the running application and a real PostgreSQL
 * database, because the rule depends on PostgreSQL's row lock.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class LastAdministratorIntegrationTests {

    private static final String USERS = "/api/v1/users";
    private static final String REFUSAL = "The organisation must keep at least one active administrator";
    private static final int RACE_ROUNDS = 10;

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private UserService administration;

    @Autowired
    private TransactionTemplate transaction;

    private final ExecutorService threads = Executors.newFixedThreadPool(2);

    @AfterEach
    void stopThreads() {
        threads.shutdownNow();
    }

    /** AC1: the only other administrator's session is from before they were deactivated. */
    @Test
    void lastActiveAdministratorCannotBeDeactivated() throws Exception {
        AppUser lastAdmin = testUsers.create("Last Admin", Role.ADMIN);
        BrowserSession staleSession = staleAdminSessionIn(lastAdmin.getOrganisationId());

        HttpResponse<String> refused = staleSession.put(activePath(lastAdmin), "{\"active\":false}");

        assertThat(refused.statusCode()).isEqualTo(409);
        assertThat(refused.body()).contains(REFUSAL);
        assertThat(activeInDatabase(lastAdmin)).isTrue();
    }

    /** AC1. */
    @Test
    void lastActiveAdministratorCannotLoseAdminRole() throws Exception {
        AppUser lastAdmin = testUsers.create("Last Admin", Role.ADMIN, Role.GARDENER);
        BrowserSession staleSession = staleAdminSessionIn(lastAdmin.getOrganisationId());

        HttpResponse<String> refused = staleSession.put(rolesPath(lastAdmin), "{\"roles\":[\"GARDENER\"]}");

        assertThat(refused.statusCode()).isEqualTo(409);
        assertThat(refused.body()).contains(REFUSAL);
        assertThat(rolesInDatabase(lastAdmin)).containsExactly("ADMIN", "GARDENER");
    }

    /** AC1: an administrator with a temporary password cannot act until they have chosen their own. */
    @Test
    void administratorWithTemporaryPasswordDoesNotCountAsActiveAdministrator() throws Exception {
        AppUser lastAdmin = testUsers.create("Last Admin", Role.ADMIN);
        AppUser newAdmin = testUsers.createIn(lastAdmin.getOrganisationId(), "New Admin", Role.ADMIN);
        testUsers.requirePasswordChange(newAdmin);
        BrowserSession staleSession = staleAdminSessionIn(lastAdmin.getOrganisationId());

        HttpResponse<String> refused = staleSession.put(activePath(lastAdmin), "{\"active\":false}");

        assertThat(refused.statusCode()).isEqualTo(409);
        assertThat(refused.body()).contains(REFUSAL);
        assertThat(activeInDatabase(lastAdmin)).isTrue();
    }

    /** AC1: losing an administrator who cannot act yet leaves the others as they were. */
    @Test
    void administratorWithTemporaryPasswordCanBeDeactivated() throws Exception {
        AppUser lastAdmin = testUsers.create("Last Admin", Role.ADMIN);
        AppUser newAdmin = testUsers.createIn(lastAdmin.getOrganisationId(), "New Admin", Role.ADMIN);
        testUsers.requirePasswordChange(newAdmin);

        HttpResponse<String> changed = loggedIn(lastAdmin).put(activePath(newAdmin), "{\"active\":false}");

        assertThat(changed.statusCode()).isEqualTo(200);
        assertThat(activeInDatabase(newAdmin)).isFalse();
    }

    /** AC1: only administrators in the same organisation count. */
    @Test
    void administratorInAnotherOrganisationDoesNotCount() throws Exception {
        AppUser lastAdmin = testUsers.create("Last Admin", Role.ADMIN);
        testUsers.create("Other Farm Admin", Role.ADMIN);
        BrowserSession staleSession = staleAdminSessionIn(lastAdmin.getOrganisationId());

        HttpResponse<String> refused = staleSession.put(activePath(lastAdmin), "{\"active\":false}");

        assertThat(refused.statusCode()).isEqualTo(409);
        assertThat(activeInDatabase(lastAdmin)).isTrue();
    }

    /** AC1: with another administrator left, deactivation and demotion work as before. */
    @Test
    void administratorCanBeRemovedWhileAnotherActiveAdministratorRemains() throws Exception {
        AppUser admin = testUsers.create("Admin", Role.ADMIN);
        AppUser leaver = testUsers.createIn(admin.getOrganisationId(), "Leaver", Role.ADMIN);
        AppUser demoted = testUsers.createIn(admin.getOrganisationId(), "Demoted", Role.ADMIN);
        BrowserSession browser = loggedIn(admin);

        assertThat(browser.put(activePath(leaver), "{\"active\":false}").statusCode()).isEqualTo(200);
        assertThat(browser.put(rolesPath(demoted), "{\"roles\":[\"GARDENER\"]}").statusCode()).isEqualTo(200);

        assertThat(activeInDatabase(leaver)).isFalse();
        assertThat(rolesInDatabase(demoted)).containsExactly("GARDENER");
    }

    /**
     * AC2, AC3: two administrators deactivate each other with requests sent at the same moment. The
     * race is run in several organisations, because without the lock it only fails when the two
     * transactions overlap. The loser gets 409, or 401 if the winner's change ended their session
     * before the request got past login.
     */
    @Test
    void administratorsDeactivatingEachOtherAtTheSameTimeKeepOneActive() throws Exception {
        for (int round = 0; round < RACE_ROUNDS; round++) {
            raceInNewOrganisation(true);
        }
    }

    /** AC2, AC3. */
    @Test
    void administratorsDemotingEachOtherAtTheSameTimeKeepOneAdministrator() throws Exception {
        for (int round = 0; round < RACE_ROUNDS; round++) {
            raceInNewOrganisation(false);
        }
    }

    /**
     * AC3, step by step: the first administrator's change holds its transaction open while the
     * second one starts. The second must wait for the lock and then see the first change. Without
     * the lock the second finishes while the first is still open, and both succeed, so this test
     * fails every time instead of only when the timing is unlucky.
     */
    @Test
    void secondDeactivationWaitsForTheLockAndSeesTheFirst() throws Exception {
        AppUser first = testUsers.create("First Admin", Role.ADMIN);
        AppUser second = testUsers.createIn(first.getOrganisationId(), "Second Admin", Role.ADMIN);

        Outcome secondOutcome = whileFirstChangeIsOpen(
                () -> administration.changeActive(signedIn(first), second.getId(), false),
                () -> administration.changeActive(signedIn(second), first.getId(), false));

        assertThat(secondOutcome.refusal()).isInstanceOf(LastActiveAdminException.class);
        assertThat(activeInDatabase(first)).isTrue();
        assertThat(activeInDatabase(second)).isFalse();
    }

    /** AC3: deactivation and removing the admin role take the same lock. */
    @Test
    void demotionWaitsForADeactivationAndSeesIt() throws Exception {
        AppUser first = testUsers.create("First Admin", Role.ADMIN);
        AppUser second = testUsers.createIn(first.getOrganisationId(), "Second Admin", Role.ADMIN);

        Outcome secondOutcome = whileFirstChangeIsOpen(
                () -> administration.changeActive(signedIn(first), second.getId(), false),
                () -> administration.changeRoles(signedIn(second), first.getId(), Set.of(Role.GARDENER)));

        assertThat(secondOutcome.refusal()).isInstanceOf(LastActiveAdminException.class);
        assertThat(rolesInDatabase(first)).containsExactly("ADMIN");
        assertThat(activeInDatabase(second)).isFalse();
    }

    /**
     * Two administrators in a new organisation deactivate, or demote, each other at the same moment.
     * Exactly one succeeds, and the organisation keeps one administrator who can act.
     */
    private void raceInNewOrganisation(boolean deactivate) throws Exception {
        AppUser first = testUsers.create("First Admin", Role.ADMIN);
        AppUser second = testUsers.createIn(first.getOrganisationId(), "Second Admin", Role.ADMIN);
        BrowserSession firstBrowser = loggedIn(first);
        BrowserSession secondBrowser = loggedIn(second);
        String change = deactivate ? "{\"active\":false}" : "{\"roles\":[\"GARDENER\"]}";
        String firstPath = deactivate ? activePath(second) : rolesPath(second);
        String secondPath = deactivate ? activePath(first) : rolesPath(first);
        CountDownLatch start = new CountDownLatch(1);

        Future<Integer> firstStatus = threads.submit(atStart(start, () -> firstBrowser.put(firstPath, change)));
        Future<Integer> secondStatus = threads.submit(atStart(start, () -> secondBrowser.put(secondPath, change)));
        start.countDown();
        List<Integer> statuses = new ArrayList<>(
                List.of(firstStatus.get(30, TimeUnit.SECONDS), secondStatus.get(30, TimeUnit.SECONDS)));

        assertThat(statuses).as("one succeeds, the other is refused").containsOnlyOnce(200);
        statuses.remove(Integer.valueOf(200));
        assertThat(statuses.getFirst()).isIn(401, 409);
        assertThat(adminsWhoCanActIn(first.getOrganisationId())).isEqualTo(1);
    }

    private static Callable<Integer> atStart(CountDownLatch start, Callable<HttpResponse<String>> request) {
        return () -> {
            start.await();
            return request.call().statusCode();
        };
    }

    /** Makes the first change and keeps it open while the second is made, and returns how the second went. */
    private Outcome whileFirstChangeIsOpen(Runnable firstChange, Runnable secondChange) throws Exception {
        return new OverlappingChanges(transaction, jdbc).whileOpen(firstChange, () -> {
            try {
                secondChange.run();
                return new Outcome(null);
            } catch (RuntimeException e) {
                return new Outcome(e);
            }
        });
    }

    /** What happened to a change: {@code refusal} is null if it succeeded. */
    private record Outcome(RuntimeException refusal) {}

    /**
     * The session of an administrator who has just been deactivated in the database, while their
     * session still holds the roles from login: the state of the losing administrator in a race.
     */
    private BrowserSession staleAdminSessionIn(UUID organisationId) throws Exception {
        AppUser staleAdmin = testUsers.createIn(organisationId, "Stale Admin", Role.ADMIN);
        BrowserSession session = loggedIn(staleAdmin);
        testUsers.deactivate(staleAdmin);
        return session;
    }

    private BrowserSession loggedIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }

    private int adminsWhoCanActIn(UUID organisationId) {
        return jdbc.sql("SELECT count(*) FROM app_user u JOIN user_role r ON r.user_id = u.id"
                        + " WHERE u.organisation_id = ? AND u.active AND NOT u.must_change_password AND r.role = 'ADMIN'")
                .param(organisationId)
                .query(Integer.class)
                .single();
    }

    private boolean activeInDatabase(AppUser user) {
        return jdbc.sql("SELECT active FROM app_user WHERE id = ?")
                .param(user.getId())
                .query(Boolean.class)
                .single();
    }

    private List<String> rolesInDatabase(AppUser user) {
        return jdbc.sql("SELECT role FROM user_role WHERE user_id = ? ORDER BY role")
                .param(user.getId())
                .query(String.class)
                .list();
    }

    private static String activePath(AppUser user) {
        return USERS + "/" + user.getId() + "/active";
    }

    private static String rolesPath(AppUser user) {
        return USERS + "/" + user.getId() + "/roles";
    }
}
