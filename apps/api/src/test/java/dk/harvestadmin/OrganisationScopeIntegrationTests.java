package dk.harvestadmin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.SoftAssertions.assertSoftly;

import dk.harvestadmin.AccessTable.Caller;
import dk.harvestadmin.AccessTable.Endpoint;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-AU-04 AC4 across the whole API: with two organisations in the database, no reading endpoint
 * answers a user from one with anything from the other (ADR-0005).
 *
 * <p>Our farm reads everything once while it is alone and once more when the other farm has data in
 * every table for the same days. The answers must be the same, which also covers totals, where the
 * other farm's figures would be hidden in a sum. The other farm then sends the same requests and must
 * see its own data, so the test does not pass on answers that are empty for everybody.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@FixedTime(TestFarm.TODAY + "T08:00:00Z")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class OrganisationScopeIntegrationTests {

    private static final String PERIOD = "?from=2030-07-01&to=2030-07-31";
    private static final String DAY = "?day=" + TestFarm.TODAY;

    /**
     * How a farm calls each reading endpoint. An endpoint with a record's id in its address gets the
     * farm's own, and is also called with the other farm's.
     */
    private static final Map<String, Function<TestFarm, String>> READS = Map.ofEntries(
            read("/api/v1/auth/me"),
            read("/api/v1/organisation"),
            read("/api/v1/crops", "?includeArchived=true"),
            read("/api/v1/categories"),
            read("/api/v1/plant-families"),
            read("/api/v1/containers"),
            read("/api/v1/customers", "?includeArchived=true"),
            read("/api/v1/seasons", "?year=2030"),
            read("/api/v1/crop-prices"),
            Map.entry("/api/v1/crop-prices/{id}", farm -> "/api/v1/crop-prices/" + farm.cropPrice),
            read("/api/v1/customer-prices"),
            Map.entry("/api/v1/customer-prices/{id}", farm -> "/api/v1/customer-prices/" + farm.customerPrice),
            read("/api/v1/harvest-plans"),
            Map.entry("/api/v1/harvest-plans/{id}", farm -> "/api/v1/harvest-plans/" + farm.plan),
            Map.entry("/api/v1/harvest-plans/weeks/{isoYear}/{isoWeek}", farm -> "/api/v1/harvest-plans/weeks/2030/31"),
            Map.entry(
                    "/api/v1/harvest-plans/{planId}/ordered-crops",
                    farm -> "/api/v1/harvest-plans/" + farm.plan + "/ordered-crops"),
            Map.entry("/api/v1/orders/weeks/{isoYear}/{isoWeek}", farm -> "/api/v1/orders/weeks/2030/31"),
            read("/api/v1/todays-harvest", DAY),
            read("/api/v1/todays-harvest/to-weigh", DAY),
            read("/api/v1/weighings", DAY),
            Map.entry("/api/v1/weighings/{id}/history", farm -> "/api/v1/weighings/" + farm.weighing + "/history"),
            read("/api/v1/weighings/missing-price"),
            read("/api/v1/unweighed-lines", DAY),
            read("/api/v1/delivery-fees", DAY),
            read("/api/v1/delivery-fee-rates"),
            read("/api/v1/overview/totals", PERIOD),
            read("/api/v1/overview/crops", PERIOD),
            read("/api/v1/overview/harvest-record", PERIOD),
            Map.entry(
                    "/api/v1/monthly-statements",
                    farm -> "/api/v1/monthly-statements?month=2030-07&customerId=" + farm.restaurant),
            read("/api/v1/users"));

    /** From Spring, about the application and not about a farm. */
    private static final Set<String> WITHOUT_FARM_DATA = Set.of("/actuator", "/v3/api-docs.yaml");

    /** Tables without an {@code organisation_id}: the farm itself, and what hangs on a user or a crop. */
    private static final Set<String> TABLES_WITHOUT_ORGANISATION =
            Set.of("organisation", "user_role", "crop_container", "flyway_schema_history");

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private JdbcClient jdbc;

    @Test
    void ac4_everyReadingEndpointIsCalledInThisTest() {
        Set<String> reading = new TreeSet<>();
        readingEndpoints().forEach(endpoint -> reading.add(endpoint.path()));

        assertThat(reading.stream().filter(path -> !READS.containsKey(path)))
                .as("Reading endpoints that are not checked for another organisation's data. Add how to call each one"
                        + " to READS, and make sure TestFarm.fill() saves something it returns")
                .isEmpty();
    }

    @Test
    void ac4_aUserFromOneOrganisationNeverReadsAnythingFromAnother() throws Exception {
        TestFarm ours = ourFarm();
        ours.fill();
        TestFarm theirs = theirFarm();
        Map<String, HttpResponse<String>> alone = readEverythingAs(ours);

        theirs.fill();
        Set<String> theirIds = idsInEveryTableOf(theirs);

        Map<String, HttpResponse<String>> together = readEverythingAs(ours);
        Map<String, HttpResponse<String>> theirOwn = readEverythingAs(theirs);
        assertSoftly(softly -> together.forEach((call, answer) -> {
            softly.assertThat(answer.statusCode()).as(call).isEqualTo(200);
            softly.assertThat(traces(answer, theirs, theirIds))
                    .as(call + " has these values from another organisation")
                    .isEmpty();
            softly.assertThat(answer.body())
                    .as(call + " answers something else when another organisation has data, e.g. in a total")
                    .isEqualTo(alone.get(call).body());
            softly.assertThat(traces(theirOwn.get(call), theirs, theirIds))
                    .as(call + " shows its own organisation nothing, so this test would not see a leak. Let"
                            + " TestFarm.fill() save something the endpoint returns")
                    .isNotEmpty();
        }));
    }

    @Test
    void ac4_anIdFromAnotherOrganisationIsNotFoundByAnyReadingEndpoint() throws Exception {
        TestFarm ours = ourFarm();
        ours.fill();
        TestFarm theirs = theirFarm();
        theirs.fill();

        assertSoftly(softly -> readingEndpoints().stream()
                .filter(endpoint -> !urlFor(endpoint, theirs).equals(urlFor(endpoint, ours)))
                .forEach(endpoint -> rolesFor(endpoint).forEach(role -> softly.assertThat(
                                get(ours.browsers.get(role), urlFor(endpoint, theirs)).statusCode())
                        .as(endpoint.name() + " as " + role + " with an id from another organisation")
                        .isEqualTo(404))));
    }

    private TestFarm ourFarm() throws Exception {
        TestFarm.Figures figures = new TestFarm.Figures(1_100, 9_100, "20.00", "25.00", "30.00", "50.00");
        return new TestFarm("Ourfarm", figures, port, testUsers, json);
    }

    private TestFarm theirFarm() throws Exception {
        TestFarm.Figures figures = new TestFarm.Figures(1_739, 71_993, "97.31", "83.17", "61.43", "77.79");
        return new TestFarm("Theirfarm", figures, port, testUsers, json);
    }

    private static Map.Entry<String, Function<TestFarm, String>> read(String path) {
        return read(path, "");
    }

    private static Map.Entry<String, Function<TestFarm, String>> read(String path, String query) {
        return Map.entry(path, farm -> path + query);
    }

    /** Every endpoint that reads something behind login. */
    private static List<Endpoint> readingEndpoints() {
        return AccessTable.ENDPOINTS.stream()
                .filter(Endpoint::reads)
                .filter(endpoint -> !endpoint.allows(Caller.NO_LOGIN))
                .filter(endpoint -> !WITHOUT_FARM_DATA.contains(endpoint.path()))
                .toList();
    }

    private static List<Role> rolesFor(Endpoint endpoint) {
        return List.of(Role.values()).stream()
                .filter(role -> endpoint.allows(Caller.valueOf(role.name())))
                .toList();
    }

    private static String urlFor(Endpoint endpoint, TestFarm farm) {
        return READS.get(endpoint.path()).apply(farm);
    }

    /** The answer to every reading endpoint for every role that may call it, by endpoint and role. */
    private static Map<String, HttpResponse<String>> readEverythingAs(TestFarm farm) {
        Map<String, HttpResponse<String>> answers = new LinkedHashMap<>();
        for (Endpoint endpoint : readingEndpoints()) {
            for (Role role : rolesFor(endpoint)) {
                answers.put(endpoint.name() + " as " + role, get(farm.browsers.get(role), urlFor(endpoint, farm)));
            }
        }
        return answers;
    }

    private static HttpResponse<String> get(BrowserSession browser, String url) {
        try {
            return browser.get(url);
        } catch (Exception e) {
            throw new IllegalStateException(url, e);
        }
    }

    /**
     * The ids of the farm's rows. Every table must have some, so a new table is either filled in
     * {@link TestFarm#fill()} or fails the test here.
     */
    private Set<String> idsInEveryTableOf(TestFarm farm) {
        List<String> tables = jdbc.sql("""
                        select table_name from information_schema.tables
                        where table_schema = 'public' and table_type = 'BASE TABLE'
                        """)
                .query(String.class)
                .list();
        Set<String> ids = new HashSet<>(Set.of(farm.organisation.toString()));
        for (String table : tables) {
            if (TABLES_WITHOUT_ORGANISATION.contains(table)) {
                continue;
            }
            List<String> ofTable = jdbc.sql("select id::text from " + table + " where organisation_id = ?")
                    .param(farm.organisation)
                    .query(String.class)
                    .list();
            assertThat(ofTable)
                    .as("Rows in " + table + ". TestFarm.fill() must save something in every table")
                    .isNotEmpty();
            ids.addAll(ofTable);
        }
        return ids;
    }

    /** The values in the answer that belong to the farm: its ids, its name for things and its figures. */
    private Set<String> traces(HttpResponse<String> answer, TestFarm farm, Set<String> ids) {
        Set<String> found = new TreeSet<>();
        collectTraces(json.readTree(answer.body()), farm, ids, found);
        return found;
    }

    private static void collectTraces(JsonNode node, TestFarm farm, Set<String> ids, Set<String> found) {
        if (node.isContainer()) {
            node.forEach(child -> collectTraces(child, farm, ids, found));
        } else if (node.isNumber()) {
            BigDecimal number = node.decimalValue();
            if (farm.figures.all().stream().anyMatch(figure -> figure.compareTo(number) == 0)) {
                found.add(number.toPlainString());
            }
        } else if (ids.contains(node.asString()) || node.asString().contains(farm.label)) {
            found.add(node.asString());
        }
    }
}
