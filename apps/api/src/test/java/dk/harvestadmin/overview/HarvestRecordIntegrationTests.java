package dk.harvestadmin.overview;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-OV-05 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 *
 * <p>Weighings are inserted directly, because the scale only takes today and yesterday and the
 * record is about any period. All names and figures are made up.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, HarvestRecordIntegrationTests.FixedClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class HarvestRecordIntegrationTests {

    private static final String RECORD = "/api/v1/overview/harvest-record";
    private static final String TODAY = "2030-04-02";

    @TestConfiguration
    static class FixedClock {

        @Bean
        @Primary
        Clock fixedClock() {
            return Clock.fixed(Instant.parse(TODAY + "T08:00:00Z"), ZoneId.of("Europe/Copenhagen"));
        }
    }

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private JdbcClient jdbc;

    private AppUser admin;
    private BrowserSession adminBrowser;
    private String kale;
    private String rocket;
    private String restaurantA;
    private String restaurantB;
    private String farmShop;

    @BeforeEach
    void logInWithTwoCropsTwoRestaurantsAndAFarmShop() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        String cabbages = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Cabbages\"}"));
        String salads = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Salads\"}"));
        kale = idOf(adminBrowser.post(
                "/api/v1/crops", "{\"name\":\"Kale\",\"variety\":\"Green\",\"categoryId\":\"" + cabbages + "\"}"));
        rocket = idOf(adminBrowser.post("/api/v1/crops", "{\"name\":\"Rocket\",\"categoryId\":\"" + salads + "\"}"));
        restaurantA = customer("Restaurant A", true);
        restaurantB = customer("Restaurant B", true);
        farmShop = customer("Farm Shop", false);
    }

    /** AC1: per week and customer, the net weight per crop and day, with the head. */
    @Nested
    class Content {

        @Test
        void harvestRecordShowsFarmNameCertNumberPeriodAndDateMade() throws Exception {
            assertThat(adminBrowser
                            .put("/api/v1/organisation/organic-cert-number", "{\"organicCertNumber\":\"DK-ØKO-000\"}")
                            .statusCode())
                    .isEqualTo(200);
            String farmName = json.readTree(adminBrowser.get("/api/v1/organisation").body())
                    .get("name")
                    .asString();

            JsonNode record = record("2030-03-01", "2030-03-31");

            assertThat(record.get("organisationName").asString()).isEqualTo(farmName);
            assertThat(record.get("organicCertNumber").asString()).isEqualTo("DK-ØKO-000");
            assertThat(record.get("from").asString()).isEqualTo("2030-03-01");
            assertThat(record.get("to").asString()).isEqualTo("2030-03-31");
            assertThat(record.get("madeOn").asString()).isEqualTo(TODAY);
        }

        @Test
        void harvestRecordWithoutCertNumberLeavesItOut() throws Exception {
            assertThat(record("2030-03-01", "2030-03-31").has("organicCertNumber")).isFalse();
        }

        @Test
        void harvestRecordShowsNetGramsPerCropAndDayPerWeekAndCustomer() throws Exception {
            weighing(kale, restaurantA, "2030-03-04", 2_000);
            weighing(kale, restaurantA, "2030-03-04", 500);
            weighing(kale, restaurantA, "2030-03-06", 1_000);
            weighing(rocket, restaurantA, "2030-03-05", 150);
            weighing(kale, restaurantB, "2030-03-05", 800);
            weighing(rocket, restaurantA, "2030-03-12", 300);

            JsonNode record = record("2030-03-01", "2030-03-31");

            JsonNode sections = record.get("sections");
            assertThat(sections).hasSize(3);
            JsonNode week10A = sections.get(0);
            assertThat(week10A.get("week").asInt()).isEqualTo(10);
            assertThat(week10A.get("weekYear").asInt()).isEqualTo(2030);
            assertThat(week10A.get("monday").asString()).isEqualTo("2030-03-04");
            assertThat(week10A.get("customerName").asString()).isEqualTo("Restaurant A");
            assertThat(week10A.get("netGrams").asLong()).isEqualTo(3_650);
            JsonNode cabbages = week10A.get("categories").get(0);
            assertThat(cabbages.get("name").asString()).isEqualTo("Cabbages");
            JsonNode kaleRow = cabbages.get("crops").get(0);
            assertThat(kaleRow.get("name").asString()).isEqualTo("Kale");
            assertThat(kaleRow.get("variety").asString()).isEqualTo("Green");
            assertThat(kaleRow.get("netGrams").asLong()).isEqualTo(3_500);
            assertThat(kaleRow.get("days")).hasSize(2);
            assertThat(kaleRow.get("days").get(0).get("day").asString()).isEqualTo("2030-03-04");
            assertThat(kaleRow.get("days").get(0).get("netGrams").asLong()).isEqualTo(2_500);
            assertThat(week10A.get("categories").get(1).get("name").asString()).isEqualTo("Salads");
            assertThat(sections.get(1).get("customerName").asString()).isEqualTo("Restaurant B");
            assertThat(sections.get(2).get("week").asInt()).isEqualTo(11);
        }

        @Test
        void weighingOutsideThePeriodIsLeftOut() throws Exception {
            // Week 9 of 2030 runs from Monday 25 February to Sunday 3 March.
            weighing(kale, restaurantA, "2030-02-28", 1_000);
            weighing(kale, restaurantA, "2030-03-01", 400);

            JsonNode record = record("2030-03-01", "2030-03-31");

            assertThat(record.get("sections")).singleElement().satisfies(section -> {
                assertThat(section.get("week").asInt()).isEqualTo(9);
                assertThat(section.get("netGrams").asLong()).isEqualTo(400);
            });
        }

        @Test
        void startAfterEndIsRejected() throws Exception {
            HttpResponse<String> response = adminBrowser.get(RECORD + "?from=2030-05-21&to=2030-05-20");

            assertThat(response.statusCode()).isEqualTo(400);
            assertThat(json.readTree(response.body()).get("detail").asString())
                    .isEqualTo(OverviewService.START_AFTER_END);
        }
    }

    /** AC3: the same totals as the overview per customer and per crop. */
    @Nested
    class SameTotalsAsOverview {

        @Test
        void harvestRecordTotalsMatchOverviewTotalsAndCropTotals() throws Exception {
            weighing(kale, restaurantA, "2030-03-04", 2_000);
            weighing(rocket, restaurantA, "2030-03-18", 350);
            weighing(kale, restaurantB, "2030-03-31", 1_250);
            weighing(rocket, farmShop, "2030-03-10", 600);
            insert(kale, restaurantB, "2030-03-20", 900, null, "MISSING");

            JsonNode record = record("2030-03-01", "2030-03-31");
            JsonNode totals = get("/api/v1/overview/totals?from=2030-03-01&to=2030-03-31");
            JsonNode crops = get("/api/v1/overview/crops?from=2030-03-01&to=2030-03-31");

            assertThat(record.get("netGrams").asLong())
                    .isEqualTo(totals.get("total").get("netGrams").asLong())
                    .isEqualTo(5_100);
            assertThat(record.get("customers")).hasSameSizeAs(totals.get("customers"));
            for (int i = 0; i < totals.get("customers").size(); i++) {
                JsonNode line = totals.get("customers").get(i);
                JsonNode summary = record.get("customers").get(i);
                assertThat(summary.get("customerId").asString()).isEqualTo(line.get("customerId").asString());
                assertThat(summary.get("netGrams").asLong())
                        .isEqualTo(line.get("totals").get("netGrams").asLong())
                        .isEqualTo(sectionGrams(record, line.get("customerId").asString()));
            }
            for (JsonNode cropLine : crops.get("crops")) {
                for (JsonNode cell : cropLine.get("customers")) {
                    assertThat(cropGrams(record, cropLine.get("cropId").asString(), cell.get("customerId").asString()))
                            .isEqualTo(cell.get("totals").get("netGrams").asLong());
                }
            }
        }

        @Test
        void deletedWeighingsDoNotCountInHarvestRecord() throws Exception {
            weighing(kale, restaurantA, "2030-03-04", 2_000);
            String deleted = weighing(kale, restaurantA, "2030-03-05", 700);
            jdbc.sql("UPDATE weighing SET deleted_at = now(), deleted_by = :admin WHERE id = :id")
                    .param("admin", admin.getId())
                    .param("id", UUID.fromString(deleted))
                    .update();

            JsonNode record = record("2030-03-01", "2030-03-31");

            assertThat(record.get("netGrams").asLong()).isEqualTo(2_000);
            JsonNode kaleRow = record.get("sections").get(0).get("categories").get(0).get("crops").get(0);
            assertThat(kaleRow.get("days")).hasSize(1);
            assertThat(kaleRow.get("netGrams").asLong()).isEqualTo(2_000);
        }

        @Test
        void freeAndMissingPriceWeighingsCountInWeight() throws Exception {
            weighing(kale, restaurantA, "2030-03-04", 1_000);
            insert(kale, restaurantA, "2030-03-05", 400, null, "FREE");
            insert(kale, restaurantA, "2030-03-06", 250, null, "MISSING");

            JsonNode record = record("2030-03-01", "2030-03-31");

            assertThat(record.get("netGrams").asLong()).isEqualTo(1_650);
            assertThat(record.get("sections").get(0).get("categories").get(0).get("crops").get(0).get("days"))
                    .hasSize(3);
        }
    }

    /** AC4 and US-AU-04: only the administrator, and only the own organisation. */
    @Nested
    class Access {

        @Test
        void kitchenIsForbidden() throws Exception {
            assertThat(loggedIn(colleague(Role.KITCHEN)).get(marchQuery()).statusCode()).isEqualTo(403);
        }

        @Test
        void gardenerWithoutAdminIsForbidden() throws Exception {
            assertThat(loggedIn(colleague(Role.GARDENER)).get(marchQuery()).statusCode()).isEqualTo(403);
        }

        @Test
        void gardenerWhoIsAlsoAdminIsAllowed() throws Exception {
            assertThat(loggedIn(colleague(Role.GARDENER, Role.ADMIN)).get(marchQuery()).statusCode())
                    .isEqualTo(200);
        }

        @Test
        void notLoggedInIsUnauthorised() throws Exception {
            assertThat(new BrowserSession(port).get(marchQuery()).statusCode()).isEqualTo(401);
        }

        @Test
        void otherOrganisationsWeighingsCropsAndCustomersAreNeverIncluded() throws Exception {
            weighing(kale, restaurantA, "2030-03-05", 1_000);
            BrowserSession other = loggedIn(testUsers.create("Other Admin", Role.ADMIN));

            HttpResponse<String> response = other.get(marchQuery());

            assertThat(response.statusCode()).isEqualTo(200);
            JsonNode theirs = json.readTree(response.body());
            assertThat(theirs.get("sections")).isEmpty();
            assertThat(theirs.get("customers")).isEmpty();
            assertThat(theirs.get("netGrams").asLong()).isZero();
            assertThat(response.body()).doesNotContain(kale, restaurantA, "Restaurant A", "Kale");
            assertThat(record("2030-03-01", "2030-03-31").get("netGrams").asLong()).isEqualTo(1_000);
        }
    }

    private static String marchQuery() {
        return RECORD + "?from=2030-03-01&to=2030-03-31";
    }

    private JsonNode record(String from, String to) throws Exception {
        return get(RECORD + "?from=" + from + "&to=" + to);
    }

    private JsonNode get(String path) throws Exception {
        HttpResponse<String> response = adminBrowser.get(path);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    /** The customer's grams added up over every section of the record. */
    private static long sectionGrams(JsonNode record, String customerId) {
        long grams = 0;
        for (JsonNode section : record.get("sections")) {
            if (section.get("customerId").asString().equals(customerId)) {
                grams += section.get("netGrams").asLong();
            }
        }
        return grams;
    }

    /** The crop's grams for the customer added up over every section of the record. */
    private static long cropGrams(JsonNode record, String cropId, String customerId) {
        long grams = 0;
        for (JsonNode section : record.get("sections")) {
            if (!section.get("customerId").asString().equals(customerId)) {
                continue;
            }
            for (JsonNode category : section.get("categories")) {
                for (JsonNode crop : category.get("crops")) {
                    if (crop.get("cropId").asString().equals(cropId)) {
                        grams += crop.get("netGrams").asLong();
                    }
                }
            }
        }
        return grams;
    }

    private String customer(String name, boolean invoiced) throws Exception {
        return idOf(adminBrowser.post(
                "/api/v1/customers", "{\"name\":\"" + name + "\",\"invoiced\":" + invoiced + "}"));
    }

    private String weighing(String cropId, String customerId, String day, int netGrams) {
        return insert(cropId, customerId, day, netGrams, new BigDecimal("40.00"), "PRICED");
    }

    private String insert(
            String cropId, String customerId, String day, int netGrams, BigDecimal pricePerKg, String status) {
        return jdbc.sql("""
                        INSERT INTO weighing (organisation_id, crop_id, customer_id, weighed_on, container_count,
                            tare_grams_each, gross_grams, net_grams, price_per_kg, price_status, created_by,
                            created_at, source)
                        VALUES (:organisation, :crop, :customer, :day, 0, 0, :grams, :grams, :price, :status,
                            :admin, now(), 'SCALE')
                        RETURNING id
                        """)
                .param("organisation", admin.getOrganisationId())
                .param("crop", UUID.fromString(cropId))
                .param("customer", UUID.fromString(customerId))
                .param("day", LocalDate.parse(day))
                .param("grams", netGrams)
                .param("price", pricePerKg)
                .param("status", status)
                .param("admin", admin.getId())
                .query(UUID.class)
                .single()
                .toString();
    }

    private AppUser colleague(Role... roles) {
        return testUsers.createIn(admin.getOrganisationId(), "Test Colleague", roles);
    }

    private String idOf(HttpResponse<String> created) throws Exception {
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json.readTree(created.body()).get("id").asString();
    }

    private BrowserSession loggedIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }
}
