package dk.harvestadmin;

import static java.util.stream.Collectors.toCollection;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.SoftAssertions.assertSoftly;

import dk.harvestadmin.AccessTable.Caller;
import dk.harvestadmin.AccessTable.Endpoint;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.net.http.HttpResponse;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;

/**
 * US-AU-04 across the whole API: every endpoint answers exactly the callers in {@link AccessTable}.
 *
 * <p>The answers are the running application's, over HTTP with cookies and CSRF tokens as from the
 * web app. The tests of each feature check its rules in detail. This one catches the endpoint that
 * forgot its rule.
 *
 * <p>A 403 must come from the role and nothing else. So every caller sends the same valid request
 * with a CSRF token that is known to work, the kitchen has a customer, and dates are today. If a
 * role without access got past its check, it would be answered like the role that has access.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@FixedTime(EndpointAccessIntegrationTests.TODAY + "T08:00:00Z")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class EndpointAccessIntegrationTests {

    static final String TODAY = "2030-07-31";

    private static final String UNKNOWN = "00000000-0000-4000-8000-000000000000";
    private static final String NAME = "{\"name\":\"Example\"}";
    private static final String PRICE = "{\"pricePerKg\":10}";
    private static final String CONTAINER = "{\"name\":\"Example\",\"icon\":\"CRATE\",\"tareGrams\":900}";
    private static final String CROP = "{\"name\":\"Example\",\"categoryId\":\"" + UNKNOWN + "\"}";
    private static final String CUSTOMER = "{\"name\":\"Example\",\"invoiced\":true}";
    private static final String SEASON = "{\"name\":\"Example\",\"fromWeek\":10,\"toWeek\":20}";
    private static final String PASSWORD_CHANGE =
            "{\"currentPassword\":\"not-the-password\",\"newPassword\":\"another-horse-battery\"}";

    /**
     * A valid body for every endpoint that needs one. Ids are unknown, so an allowed request is
     * mostly answered 404 and changes nothing.
     */
    private static final Map<String, String> BODIES = Map.ofEntries(
            Map.entry("PUT /api/v1/auth/password", PASSWORD_CHANGE),
            Map.entry("PUT /api/v1/organisation/organic-cert-number", "{\"organicCertNumber\":\"DK-ØKO-000\"}"),
            Map.entry("POST /api/v1/crops", CROP),
            Map.entry("PUT /api/v1/crops/{id}", CROP),
            Map.entry("POST /api/v1/categories", NAME),
            Map.entry("PUT /api/v1/categories/{id}", NAME),
            Map.entry("POST /api/v1/plant-families", NAME),
            Map.entry("PUT /api/v1/plant-families/{id}", NAME),
            Map.entry("POST /api/v1/containers", CONTAINER),
            Map.entry("PUT /api/v1/containers/{id}", CONTAINER),
            Map.entry("POST /api/v1/customers", CUSTOMER),
            Map.entry("PUT /api/v1/customers/{id}", CUSTOMER),
            Map.entry("POST /api/v1/seasons", SEASON),
            Map.entry("PUT /api/v1/seasons/{id}", SEASON),
            Map.entry(
                    "POST /api/v1/crop-prices",
                    "{\"cropId\":\"" + UNKNOWN + "\",\"fromYear\":2030,\"fromWeek\":31,\"pricePerKg\":10}"),
            Map.entry(
                    "POST /api/v1/crop-prices/new-period",
                    "{\"fromYear\":2030,\"fromWeek\":31,\"prices\":[{\"cropId\":\"" + UNKNOWN + "\",\"pricePerKg\":10}]}"),
            Map.entry("PUT /api/v1/crop-prices/{id}", PRICE),
            Map.entry(
                    "POST /api/v1/customer-prices",
                    "{\"cropId\":\"" + UNKNOWN + "\",\"customerId\":\"" + UNKNOWN
                            + "\",\"fromYear\":2030,\"fromWeek\":31,\"pricePerKg\":10}"),
            Map.entry("PUT /api/v1/customer-prices/{id}", PRICE),
            Map.entry("POST /api/v1/harvest-plans", "{\"isoYear\":2030,\"isoWeek\":31}"),
            Map.entry("POST /api/v1/harvest-plans/{planId}/items", "{\"cropId\":\"" + UNKNOWN + "\",\"status\":\"NEW\"}"),
            Map.entry(
                    "POST /api/v1/harvest-plans/{planId}/items/batch",
                    "{\"items\":[{\"cropId\":\"" + UNKNOWN + "\",\"status\":\"NEW\"}]}"),
            Map.entry(
                    "PATCH /api/v1/harvest-plans/{planId}/items/batch",
                    "{\"cropIds\":[\"" + UNKNOWN + "\"],\"status\":\"PAUSE\"}"),
            Map.entry("PATCH /api/v1/harvest-plans/{planId}/items/{itemId}", "{\"status\":\"PAUSE\"}"),
            Map.entry("PUT /api/v1/orders/items/{itemId}/days/{day}", "{\"lines\":[]}"),
            Map.entry("PUT /api/v1/todays-harvest/lines/{lineId}/harvested", "{\"harvested\":true}"),
            Map.entry("PUT /api/v1/todays-harvest/lines/{lineId}/closed", "{\"closed\":true}"),
            Map.entry(
                    "POST /api/v1/todays-harvest/lines/{lineId}/weighings",
                    "{\"idempotencyKey\":\"" + UNKNOWN + "\",\"grossGrams\":1000}"),
            Map.entry(
                    "POST /api/v1/weighings",
                    "{\"idempotencyKey\":\"" + UNKNOWN + "\",\"cropId\":\"" + UNKNOWN + "\",\"customerId\":\"" + UNKNOWN
                            + "\",\"grossGrams\":1000,\"weighedOn\":\"" + TODAY + "\"}"),
            Map.entry(
                    "PUT /api/v1/weighings/{id}",
                    "{\"cropId\":\"" + UNKNOWN + "\",\"customerId\":\"" + UNKNOWN + "\",\"grossGrams\":1000}"),
            Map.entry("PUT /api/v1/weighings/{id}/free", "{\"free\":true}"),
            Map.entry(
                    "POST /api/v1/unweighed-lines",
                    "{\"idempotencyKey\":\"" + UNKNOWN + "\",\"customerId\":\"" + UNKNOWN + "\",\"lineDate\":\"" + TODAY
                            + "\",\"source\":\"VEJNING\",\"description\":\"Example\",\"quantity\":1,\"unitPrice\":10}"),
            Map.entry(
                    "PUT /api/v1/unweighed-lines/{id}",
                    "{\"customerId\":\"" + UNKNOWN + "\",\"description\":\"Example\",\"quantity\":1,\"unitPrice\":10}"),
            Map.entry("PUT /api/v1/delivery-fee-rates/{validFrom}", "{\"amount\":10}"),
            Map.entry(
                    "POST /api/v1/users",
                    "{\"name\":\"Example\",\"email\":\"access-test@example.com\",\"temporaryPassword\":\"" + TestUsers.PASSWORD
                            + "\",\"roles\":[\"GARDENER\"]}"),
            Map.entry("PUT /api/v1/users/{id}/roles", "{\"roles\":[\"GARDENER\"]}"),
            Map.entry("PUT /api/v1/users/{id}/active", "{\"active\":true}"),
            Map.entry("PUT /api/v1/users/{id}/customer", "{\"customerId\":\"" + UNKNOWN + "\"}"),
            Map.entry("PUT /api/v1/users/{id}/password", "{\"temporaryPassword\":\"" + TestUsers.PASSWORD + "\"}"));

    /** The query parameters an endpoint cannot be called without. */
    private static final Map<String, String> QUERIES = Map.ofEntries(
            Map.entry("GET /api/v1/seasons", "?year=2030"),
            Map.entry("POST /api/v1/seasons", "?year=2030"),
            Map.entry("PUT /api/v1/seasons/{id}", "?year=2030"),
            Map.entry("GET /api/v1/todays-harvest", "?day=" + TODAY),
            Map.entry("GET /api/v1/todays-harvest/to-weigh", "?day=" + TODAY),
            Map.entry("GET /api/v1/weighings", "?day=" + TODAY),
            Map.entry("GET /api/v1/unweighed-lines", "?day=" + TODAY),
            Map.entry("GET /api/v1/delivery-fees", "?day=" + TODAY),
            Map.entry("GET /api/v1/overview/totals", "?from=" + TODAY + "&to=" + TODAY),
            Map.entry("GET /api/v1/overview/crops", "?from=" + TODAY + "&to=" + TODAY),
            Map.entry("GET /api/v1/overview/harvest-record", "?from=" + TODAY + "&to=" + TODAY),
            Map.entry("GET /api/v1/monthly-statements", "?month=2030-07&customerId=" + UNKNOWN));

    /** Rejected before or by the access check, or not understood, so it says nothing about access. */
    private static final Set<Integer> NOT_A_SIGN_OF_ACCESS = Set.of(400, 401, 403, 405, 415);

    @LocalServerPort
    private int port;

    @Autowired
    private ApplicationContext application;

    @Autowired
    private TestUsers testUsers;

    @Test
    void ac5_everyEndpointIsInTheAccessTable() {
        Set<String> inTable =
                AccessTable.ENDPOINTS.stream().map(Endpoint::name).collect(toCollection(TreeSet::new));
        Set<String> inApplication = AccessTable.endpointsOf(application);

        assertThat(inApplication.stream().filter(name -> !inTable.contains(name)))
                .as("Endpoints without a line in AccessTable. Decide who may call each one, protect its service"
                        + " method with @PreAuthorize, and add its line to the table. If it needs a body or query"
                        + " parameters, add an example in this class. If it reads, also add how to call it in"
                        + " OrganisationScopeIntegrationTests")
                .isEmpty();
        assertThat(inTable.stream().filter(name -> !inApplication.contains(name)))
                .as("Lines in AccessTable for endpoints that no longer exist. Remove them")
                .isEmpty();
    }

    @TestFactory
    Stream<DynamicTest> ac5_everyEndpointAnswersOnlyTheCallersInTheTable() throws Exception {
        Map<Set<Caller>, BrowserSession> loggedIn = loggedInCallers();
        return AccessTable.ENDPOINTS.stream().map(endpoint -> DynamicTest.dynamicTest(endpoint.name(), () -> {
            if (endpoint.allows(Caller.NO_LOGIN)) {
                // Logging in or out would end the callers' own sessions.
                assertIsLetIn(endpoint, "nobody logged in", send(endpoint, notLoggedIn()));
                return;
            }
            assertThat(send(endpoint, notLoggedIn()).statusCode())
                    .as(endpoint.name() + " without a login")
                    .isEqualTo(401);
            assertSoftly(softly -> loggedIn.forEach((roles, browser) -> {
                String caller = endpoint.name() + " as " + roles;
                int status = send(endpoint, browser).statusCode();
                if (endpoint.allows(roles.toArray(Caller[]::new))) {
                    softly.assertThat(isLetIn(status))
                            .as(caller + " is allowed in AccessTable, but was answered " + status)
                            .isTrue();
                } else {
                    softly.assertThat(status)
                            .as(caller + " is not allowed in AccessTable. 400 means that the example body is invalid")
                            .isEqualTo(403);
                }
            }));
        }));
    }

    /** AC1. The table is checked against the application above, so these say what the table must hold. */
    @Test
    void ac1_kitchenCannotChangePricesHarvestPlansOrWeighings() {
        List<Endpoint> changes = changesUnder(
                "/api/v1/crop-prices",
                "/api/v1/customer-prices",
                "/api/v1/harvest-plans",
                "/api/v1/weighings",
                "/api/v1/todays-harvest");

        assertThat(changes).isNotEmpty().noneMatch(change -> change.allows(Caller.KITCHEN));
    }

    /** The decision of 2026-12-22: the order page is the only place a kitchen sees prices and the plan. */
    @Test
    void ac1_kitchenReadsPricesAndTheHarvestPlanOnlyOnTheOrderPage() {
        assertThat(AccessTable.ENDPOINTS)
                .filteredOn(endpoint -> endpoint.path().matches("/api/v1/(crop-prices|customer-prices|harvest-plans).*"))
                .isNotEmpty()
                .noneMatch(endpoint -> endpoint.allows(Caller.KITCHEN));
    }

    /** AC2. */
    @Test
    void ac2_gardenerWithoutAdminCannotChangePricesOrTheDeliveryFeeAmount() {
        List<Endpoint> changes =
                changesUnder("/api/v1/crop-prices", "/api/v1/customer-prices", "/api/v1/delivery-fee-rates");

        assertThat(changes).isNotEmpty().noneMatch(change -> change.allows(Caller.GARDENER));
    }

    private static List<Endpoint> changesUnder(String... paths) {
        return AccessTable.ENDPOINTS.stream()
                .filter(endpoint -> !endpoint.reads())
                .filter(endpoint -> Stream.of(paths).anyMatch(endpoint.path()::startsWith))
                .toList();
    }

    /** One browser for each kind of user in the table, and one with two roles, whose access adds up. */
    private Map<Set<Caller>, BrowserSession> loggedInCallers() throws Exception {
        AppUser admin = testUsers.create("Test Admin", Role.ADMIN);
        UUID farm = admin.getOrganisationId();
        AppUser newcomer = testUsers.createIn(farm, "Test Newcomer", Role.ADMIN);
        testUsers.requirePasswordChange(newcomer);
        AppUser kitchen = testUsers.createIn(farm, "Test Kitchen", Role.KITCHEN);

        Map<Set<Caller>, BrowserSession> callers = new LinkedHashMap<>();
        callers.put(Set.of(Caller.NO_ROLE), logIn(newcomer));
        callers.put(Set.of(Caller.GARDENER), logIn(testUsers.createIn(farm, "Test Gardener", Role.GARDENER)));
        callers.put(Set.of(Caller.KITCHEN), logIn(kitchen));
        callers.put(Set.of(Caller.ADMIN), logIn(admin));
        callers.put(
                Set.of(Caller.GARDENER, Caller.ADMIN),
                logIn(testUsers.createIn(farm, "Test Gardener and Admin", Role.GARDENER, Role.ADMIN)));

        giveTheKitchenACustomer(callers.get(Set.of(Caller.ADMIN)), kitchen);
        for (Map.Entry<Set<Caller>, BrowserSession> caller : callers.entrySet()) {
            assertThat(caller.getValue().put("/api/v1/auth/password", PASSWORD_CHANGE).statusCode())
                    .as("The CSRF token of " + caller.getKey() + " works, so a later 403 is about the role")
                    .isEqualTo(422);
        }
        return callers;
    }

    /** Without a customer a kitchen is answered 403 for a reason that is not its role (US-BE-01 AC7). */
    private static void giveTheKitchenACustomer(BrowserSession admin, AppUser kitchen) throws Exception {
        HttpResponse<String> customer =
                admin.post("/api/v1/customers", "{\"name\":\"Restaurant A\",\"invoiced\":true}");
        String id = customer.body().replaceFirst(".*\"id\":\"([^\"]+)\".*", "$1");
        assertThat(admin.put("/api/v1/users/" + kitchen.getId() + "/customer", "{\"customerId\":\"" + id + "\"}")
                        .statusCode())
                .isEqualTo(200);
    }

    private BrowserSession logIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }

    /** A browser with a CSRF token but no session, so a change is refused for the missing login (401). */
    private BrowserSession notLoggedIn() throws Exception {
        BrowserSession browser = new BrowserSession(port);
        browser.get("/api/v1/auth/me");
        return browser;
    }

    private HttpResponse<String> send(Endpoint endpoint, BrowserSession browser) {
        String url = endpoint.path()
                        .replaceAll("\\{(day|validFrom)}", TODAY)
                        .replace("{isoYear}", "2030")
                        .replace("{isoWeek}", "31")
                        .replace("**", "ping")
                        .replaceAll("\\{\\w+}", UNKNOWN)
                + QUERIES.getOrDefault(endpoint.name(), "");
        try {
            return ApiRequests.send(browser, endpoint.method(), url, bodyFor(endpoint));
        } catch (Exception e) {
            throw new IllegalStateException(endpoint.name(), e);
        }
    }

    private String bodyFor(Endpoint endpoint) {
        if (endpoint.name().equals("POST /api/v1/auth/login")) {
            AppUser user = testUsers.create("Test User", Role.GARDENER);
            return BrowserSession.loginJson(user.getEmail(), TestUsers.PASSWORD);
        }
        return BODIES.getOrDefault(endpoint.name(), "");
    }

    private static void assertIsLetIn(Endpoint endpoint, String caller, HttpResponse<String> response) {
        assertThat(isLetIn(response.statusCode()))
                .as(endpoint.name() + " with " + caller + " was answered " + response.statusCode())
                .isTrue();
    }

    /** Whether the request got past the access check: it was carried out, or the record does not exist. */
    private static boolean isLetIn(int status) {
        return status < 500 && !NOT_A_SIGN_OF_ACCESS.contains(status);
    }
}
