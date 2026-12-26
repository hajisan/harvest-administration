package dk.harvestadmin.unweighedlines;

import static dk.harvestadmin.OverlappingChanges.signedIn;
import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.FixedTime;
import dk.harvestadmin.OverlappingChanges;
import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.time.LocalDate;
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
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-MO-04 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04. All names and
 * figures are made up.
 *
 * <p>Today is Tuesday 12 March 2030 in Danish time, as in AC1. Weighings are inserted directly,
 * because only the amounts on the statement matter here.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@FixedTime(UnweighedLineIntegrationTests.TODAY + "T08:00:00Z")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class UnweighedLineIntegrationTests {

    private static final String LINES = "/api/v1/unweighed-lines";
    static final String TODAY = "2030-03-12";
    private static final String YESTERDAY = "2030-03-11";
    private static final String DAY_BEFORE_YESTERDAY = "2030-03-10";

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private TransactionTemplate transaction;

    @Autowired
    private UnweighedLineService service;

    private AppUser admin;
    private BrowserSession adminBrowser;
    private BrowserSession gardenerBrowser;
    private String kale;
    private String restaurantA;
    private String restaurantB;
    private String farmShop;

    @BeforeEach
    void logInWithACropTwoRestaurantsAndAFarmShop() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardenerBrowser = loggedIn(colleague(Role.GARDENER));
        String cabbages = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Cabbages\"}"));
        kale = idOf(adminBrowser.post("/api/v1/crops", "{\"name\":\"Kale\",\"categoryId\":\"" + cabbages + "\"}"));
        restaurantA = customer("Restaurant A", true);
        restaurantB = customer("Restaurant B", true);
        farmShop = customer("Farm Shop", false);
    }

    /** AC1: a gardener adds a line on the day in Vejning, and it is on the month's statement and in its total. */
    @Nested
    class Vejning {

        @Test
        void gardenerAddsLineOnTheDayAndItIsOnTheStatementWithItsAmount() throws Exception {
            weighing(restaurantB, "2030-03-04", 1_000, "40.00");

            HttpResponse<String> created =
                    add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket of flowers", 3, "200");

            assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
            JsonNode line = json.readTree(created.body());
            assertThat(line.get("lineDate").asString()).isEqualTo(TODAY);
            assertThat(line.get("source").asString()).isEqualTo("VEJNING");
            assertThat(amount(line)).isEqualByComparingTo("600.00");

            JsonNode march = statement(restaurantB, "2030-03");
            assertThat(otherLines(march)).containsExactly(TODAY + " Bucket of flowers 3 × 200.00 = 600.00 VEJNING");
            assertThat(amount(march.get("total"))).isEqualByComparingTo("640.00");
            assertThat(march.get("total").get("unweighedLines").asInt()).isEqualTo(1);
            assertThat(amount(march.get("total").get("unweighedAmount").asString())).isEqualByComparingTo("600.00");
        }

        @Test
        void vejningListsTheDaysLinesFromVejningOnly() throws Exception {
            String today = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket of flowers", 3, "200"));
            idOf(add(gardenerBrowser, restaurantA, YESTERDAY, "VEJNING", "Eggs", 10, "3.50"));
            idOf(add(adminBrowser, restaurantB, TODAY, "STATEMENT", "Wreath", 1, "150"));

            assertThat(idsOn(gardenerBrowser, TODAY)).containsExactly(today);
        }

        @Test
        void lineOnlyCountsOnTheStatementOfItsCustomerAndMonth() throws Exception {
            idOf(add(gardenerBrowser, restaurantB, YESTERDAY, "VEJNING", "Bucket of flowers", 3, "200"));

            assertThat(otherLines(statement(restaurantA, "2030-03"))).isEmpty();
            assertThat(otherLines(statement(restaurantB, "2030-02"))).isEmpty();
            assertThat(otherLines(statement(restaurantB, "2030-03"))).hasSize(1);
        }
    }

    /** AC2: the administrator adds a forgotten line on the statement, and it counts like one from Vejning. */
    @Nested
    class Statement {

        @Test
        void adminAddsForgottenLineWithADateInTheMonth() throws Exception {
            idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket of flowers", 3, "200"));

            HttpResponse<String> created =
                    add(adminBrowser, restaurantB, "2030-03-02", "STATEMENT", "Forgotten wreath", 2, "75.50");

            assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
            JsonNode march = statement(restaurantB, "2030-03");
            assertThat(otherLines(march))
                    .containsExactly(
                            "2030-03-02 Forgotten wreath 2 × 75.50 = 151.00 STATEMENT",
                            TODAY + " Bucket of flowers 3 × 200.00 = 600.00 VEJNING");
            assertThat(amount(march.get("total"))).isEqualByComparingTo("751.00");
        }

        /** AC3: each line says where it was registered. */
        @Test
        void eachLineShowsWhereItWasRegistered() throws Exception {
            idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket of flowers", 1, "200"));
            idOf(add(adminBrowser, restaurantB, TODAY, "STATEMENT", "Wreath", 1, "150"));

            List<String> sources = new ArrayList<>();
            for (JsonNode line : statement(restaurantB, "2030-03").get("unweighedLines")) {
                sources.add(line.get("description").asString() + " " + line.get("source").asString());
            }
            assertThat(sources).containsExactlyInAnyOrder("Bucket of flowers VEJNING", "Wreath STATEMENT");
        }

        /** AC6: a line counts in kr. only, never in kg or as a weighing. */
        @Test
        void lineCountsInKrNotKg() throws Exception {
            weighing(restaurantB, "2030-03-04", 1_250, "40.00");
            idOf(add(adminBrowser, restaurantB, "2030-03-05", "STATEMENT", "Bucket of flowers", 3, "200"));

            JsonNode total = statement(restaurantB, "2030-03").get("total");

            assertThat(total.get("netGrams").asLong()).isEqualTo(1_250);
            assertThat(total.get("weighings").asInt()).isEqualTo(1);
            assertThat(amount(total)).isEqualByComparingTo("650.00");
        }

        @Test
        void monthWithOnlyLinesWithoutAWeighingHasThemInItsTotal() throws Exception {
            idOf(add(adminBrowser, restaurantB, "2030-02-14", "STATEMENT", "Bucket of flowers", 2, "200"));

            JsonNode february = statement(restaurantB, "2030-02");

            assertThat(february.get("lines")).isEmpty();
            assertThat(amount(february.get("total"))).isEqualByComparingTo("400.00");
        }
    }

    /** AC4: a customer that is not invoiced cannot have a line. */
    @Nested
    class NotInvoiced {

        @Test
        void lineForCustomerNotInvoicedIsRejected() throws Exception {
            HttpResponse<String> response = add(gardenerBrowser, farmShop, TODAY, "VEJNING", "Bucket", 1, "200");

            assertThat(response.statusCode()).isEqualTo(409);
            assertThat(detail(response)).isEqualTo(UnweighedLineService.NOT_INVOICED);
            assertThat(rows()).isZero();
        }

        @Test
        void lineCannotBeMovedToCustomerNotInvoiced() throws Exception {
            String id = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 1, "200"));

            HttpResponse<String> response = change(gardenerBrowser, id, farmShop, "Bucket", 1, "200");

            assertThat(response.statusCode()).isEqualTo(409);
            assertThat(detail(response)).isEqualTo(UnweighedLineService.NOT_INVOICED);
        }

        @Test
        void archivedCustomerCannotGetANewLine() throws Exception {
            assertThat(adminBrowser.post("/api/v1/customers/" + restaurantA + "/archive", "").statusCode())
                    .isEqualTo(200);

            assertThat(add(gardenerBrowser, restaurantA, TODAY, "VEJNING", "Bucket", 1, "200").statusCode())
                    .isEqualTo(409);
        }
    }

    /** AC5: a changed line is shown changed, and a removed line no longer counts. */
    @Nested
    class ChangingAndRemoving {

        @Test
        void changedLineIsShownChangedOnTheStatement() throws Exception {
            String id = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket of flowers", 3, "200"));

            HttpResponse<String> changed = change(gardenerBrowser, id, restaurantB, "Two buckets", 2, "150");

            assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
            JsonNode march = statement(restaurantB, "2030-03");
            assertThat(otherLines(march)).containsExactly(TODAY + " Two buckets 2 × 150.00 = 300.00 VEJNING");
            assertThat(amount(march.get("total"))).isEqualByComparingTo("300.00");
            assertThat(jdbc.sql("SELECT changed_by FROM unweighed_line WHERE id = :id")
                            .param("id", UUID.fromString(id))
                            .query(UUID.class)
                            .single())
                    .isNotNull();
        }

        @Test
        void lineMovedToAnotherCustomerLeavesTheFirstStatement() throws Exception {
            String id = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 1, "200"));

            assertThat(change(gardenerBrowser, id, restaurantA, "Bucket", 1, "200").statusCode()).isEqualTo(200);

            assertThat(otherLines(statement(restaurantB, "2030-03"))).isEmpty();
            assertThat(otherLines(statement(restaurantA, "2030-03"))).hasSize(1);
        }

        @Test
        void removedLineNoLongerCountsInTheTotalAndIsKept() throws Exception {
            weighing(restaurantB, "2030-03-04", 1_000, "40.00");
            String id = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 3, "200"));

            assertThat(gardenerBrowser.delete(LINES + "/" + id).statusCode()).isEqualTo(204);

            JsonNode march = statement(restaurantB, "2030-03");
            assertThat(otherLines(march)).isEmpty();
            assertThat(amount(march.get("total"))).isEqualByComparingTo("40.00");
            assertThat(idsOn(gardenerBrowser, TODAY)).isEmpty();
            assertThat(rows()).isEqualTo(1);
            assertThat(gardenerBrowser.delete(LINES + "/" + id).statusCode()).isEqualTo(404);
            assertThat(change(gardenerBrowser, id, restaurantB, "Bucket", 1, "1").statusCode()).isEqualTo(404);
        }
    }

    /** #166: two changes to the same line at the same time are made one after the other (AC3). */
    @Nested
    class AtTheSameTime {

        /** #166: the second change waits for the first and is the one that stays. */
        @Test
        void ac3_twoChangesAreAppliedInOrderAndTheLastWins() throws Exception {
            String id = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket of flowers", 3, "200"));

            HttpResponse<String> second = overlapping().whileOpen(
                    () -> service.change(signedIn(admin), UUID.fromString(id), flowers(4)),
                    () -> change(gardenerBrowser, id, restaurantB, "Bucket of flowers", 5, "200"));

            assertThat(second.statusCode()).as(second.body()).isEqualTo(200);
            assertThat(otherLines(statement(restaurantB, "2030-03")))
                    .containsExactly(TODAY + " Bucket of flowers 5 × 200.00 = 1000.00 VEJNING");
            assertThat(changedBy(id)).isNotEqualTo(admin.getId());
        }

        /** #166: a line has no history, only who changed it last, so the same change twice is one line. */
        @Test
        void ac3_theSameChangeTwiceLeavesOneLineWithTheLastWhoChangedIt() throws Exception {
            String id = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket of flowers", 3, "200"));

            HttpResponse<String> second = overlapping().whileOpen(
                    () -> service.change(signedIn(admin), UUID.fromString(id), flowers(4)),
                    () -> change(gardenerBrowser, id, restaurantB, "Bucket of flowers", 4, "200"));

            assertThat(second.statusCode()).as(second.body()).isEqualTo(200);
            assertThat(otherLines(statement(restaurantB, "2030-03")))
                    .containsExactly(TODAY + " Bucket of flowers 4 × 200.00 = 800.00 VEJNING");
            assertThat(changedBy(id)).isNotEqualTo(admin.getId());
        }

        @Test
        void aLineRemovedDuringAChangeStaysRemoved() throws Exception {
            String id = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket of flowers", 3, "200"));

            HttpResponse<String> second = overlapping().whileOpen(
                    () -> service.change(signedIn(admin), UUID.fromString(id), flowers(4)),
                    () -> gardenerBrowser.delete(LINES + "/" + id));

            assertThat(second.statusCode()).isEqualTo(204);
            assertThat(otherLines(statement(restaurantB, "2030-03"))).isEmpty();
        }

        @Test
        void aChangeDuringARemovalFindsTheLineRemoved() throws Exception {
            String id = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket of flowers", 3, "200"));

            HttpResponse<String> second = overlapping().whileOpen(
                    () -> service.remove(signedIn(admin), UUID.fromString(id)),
                    () -> change(gardenerBrowser, id, restaurantB, "Bucket of flowers", 5, "200"));

            assertThat(second.statusCode()).isEqualTo(404);
            assertThat(otherLines(statement(restaurantB, "2030-03"))).isEmpty();
        }

        private OverlappingChanges overlapping() {
            return new OverlappingChanges(transaction, jdbc);
        }

        private UnweighedLineValues flowers(int quantity) {
            return new UnweighedLineValues(
                    UUID.fromString(restaurantB), "Bucket of flowers", quantity, new BigDecimal("200"));
        }

        private UUID changedBy(String id) {
            return jdbc.sql("SELECT changed_by FROM unweighed_line WHERE id = ?")
                    .param(UUID.fromString(id))
                    .query(UUID.class)
                    .single();
        }
    }

    /** AC7: a missing text, a quantity below 1 or a negative price is rejected with a clear message. */
    @Nested
    class Validation {

        @Test
        void missingTextIsRejected() throws Exception {
            HttpResponse<String> response = add(gardenerBrowser, restaurantB, TODAY, "VEJNING", " ", 1, "200");

            assertThat(response.statusCode()).isEqualTo(400);
            assertThat(detail(response)).contains("text");
        }

        @Test
        void quantityBelowOneIsRejected() throws Exception {
            HttpResponse<String> response = add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 0, "200");

            assertThat(response.statusCode()).isEqualTo(400);
            assertThat(detail(response)).contains("quantity");
        }

        @Test
        void negativePricePerPieceIsRejected() throws Exception {
            HttpResponse<String> response = add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 1, "-1");

            assertThat(response.statusCode()).isEqualTo(400);
            assertThat(detail(response)).contains("price per piece");
        }

        @Test
        void invalidChangeIsRejectedAndTheLineIsUnchanged() throws Exception {
            String id = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 3, "200"));

            assertThat(change(gardenerBrowser, id, restaurantB, "", 3, "200").statusCode()).isEqualTo(400);
            assertThat(change(gardenerBrowser, id, restaurantB, "Bucket", 0, "200").statusCode()).isEqualTo(400);
            assertThat(change(gardenerBrowser, id, restaurantB, "Bucket", 3, "-5").statusCode()).isEqualTo(400);

            assertThat(otherLines(statement(restaurantB, "2030-03")))
                    .containsExactly(TODAY + " Bucket 3 × 200.00 = 600.00 VEJNING");
        }

        @Test
        void missingDayOrKeyIsRejected() throws Exception {
            String withoutDay = "{\"idempotencyKey\":\"" + UUID.randomUUID() + "\",\"customerId\":\"" + restaurantB
                    + "\",\"source\":\"VEJNING\",\"description\":\"Bucket\",\"quantity\":1,\"unitPrice\":1}";
            String withoutKey = "{\"customerId\":\"" + restaurantB + "\",\"lineDate\":\"" + TODAY
                    + "\",\"source\":\"VEJNING\",\"description\":\"Bucket\",\"quantity\":1,\"unitPrice\":1}";

            assertThat(gardenerBrowser.post(LINES, withoutDay).statusCode()).isEqualTo(400);
            assertThat(gardenerBrowser.post(LINES, withoutKey).statusCode()).isEqualTo(400);
        }
    }

    /**
     * AC8: the same key saves a line once, so the offline queue (US-OF-02) can send it again with the
     * day it was registered on the device.
     */
    @Nested
    class SavedOnce {

        @Test
        void sameKeySentAgainAnswersTheSavedLineAndSavesOne() throws Exception {
            String key = UUID.randomUUID().toString();
            HttpResponse<String> first = add(gardenerBrowser, key, restaurantB, TODAY, "VEJNING", "Bucket", 3, "200");

            HttpResponse<String> again =
                    add(gardenerBrowser, key, restaurantB, TODAY, "VEJNING", "Bucket", 4, "250");

            assertThat(first.statusCode()).isEqualTo(201);
            assertThat(again.statusCode()).isEqualTo(200);
            assertThat(json.readTree(again.body()).get("id").asString())
                    .isEqualTo(json.readTree(first.body()).get("id").asString());
            assertThat(json.readTree(again.body()).get("quantity").asInt()).isEqualTo(3);
            assertThat(rows()).isEqualTo(1);
        }

        @Test
        void lineQueuedYesterdayKeepsItsDayWhenSentToday() throws Exception {
            HttpResponse<String> sent = add(gardenerBrowser, restaurantB, YESTERDAY, "VEJNING", "Bucket", 1, "200");

            assertThat(sent.statusCode()).isEqualTo(201);
            assertThat(json.readTree(sent.body()).get("lineDate").asString()).isEqualTo(YESTERDAY);
        }

        @Test
        void sameKeyForAnotherCustomerIsAConflict() throws Exception {
            String key = UUID.randomUUID().toString();
            add(gardenerBrowser, key, restaurantB, TODAY, "VEJNING", "Bucket", 3, "200");

            HttpResponse<String> other = add(gardenerBrowser, key, restaurantA, TODAY, "VEJNING", "Bucket", 3, "200");

            assertThat(other.statusCode()).isEqualTo(409);
            assertThat(rows()).isEqualTo(1);
        }

        @Test
        void keyFromAnotherOrganisationSavesANewLine() throws Exception {
            String key = UUID.randomUUID().toString();
            add(gardenerBrowser, key, restaurantB, TODAY, "VEJNING", "Bucket", 3, "200");
            BrowserSession other = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String otherRestaurant = idOf(other.post("/api/v1/customers", "{\"name\":\"Restaurant X\",\"invoiced\":true}"));

            assertThat(add(other, key, otherRestaurant, TODAY, "VEJNING", "Bucket", 3, "200").statusCode())
                    .isEqualTo(201);
        }
    }

    /** AC8 and US-AU-04: roles, days and organisation scope. */
    @Nested
    class Access {

        @Test
        void kitchenCannotAddChangeRemoveOrReadLines() throws Exception {
            String id = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 1, "200"));
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(add(kitchen, restaurantB, TODAY, "VEJNING", "Bucket", 1, "200").statusCode()).isEqualTo(403);
            assertThat(change(kitchen, id, restaurantB, "Bucket", 2, "200").statusCode()).isEqualTo(403);
            assertThat(kitchen.delete(LINES + "/" + id).statusCode()).isEqualTo(403);
            assertThat(kitchen.get(LINES + "?day=" + TODAY).statusCode()).isEqualTo(403);
            assertThat(rows()).isEqualTo(1);
        }

        @Test
        void gardenerWithoutAdminAddsChangesAndRemovesLinesFromVejningTodayAndYesterday() throws Exception {
            for (String day : List.of(TODAY, YESTERDAY)) {
                String id = idOf(add(gardenerBrowser, restaurantB, day, "VEJNING", "Bucket", 1, "200"));
                assertThat(change(gardenerBrowser, id, restaurantB, "Bucket", 2, "200").statusCode())
                        .isEqualTo(200);
                assertThat(gardenerBrowser.delete(LINES + "/" + id).statusCode()).isEqualTo(204);
            }
        }

        @Test
        void gardenerWithoutAdminCannotAddLinesOnOtherDays() throws Exception {
            for (String day : List.of(DAY_BEFORE_YESTERDAY, "2030-03-13")) {
                HttpResponse<String> response = add(gardenerBrowser, restaurantB, day, "VEJNING", "Bucket", 1, "200");
                assertThat(response.statusCode()).as(day).isEqualTo(403);
            }
            assertThat(rows()).isZero();
        }

        @Test
        void gardenerWithoutAdminCannotChangeOrRemoveLinesFromOtherDays() throws Exception {
            String id = idOf(add(adminBrowser, restaurantB, DAY_BEFORE_YESTERDAY, "VEJNING", "Bucket", 1, "200"));

            assertThat(change(gardenerBrowser, id, restaurantB, "Bucket", 2, "200").statusCode()).isEqualTo(403);
            assertThat(gardenerBrowser.delete(LINES + "/" + id).statusCode()).isEqualTo(403);
            assertThat(otherLines(statement(restaurantB, "2030-03")))
                    .containsExactly(DAY_BEFORE_YESTERDAY + " Bucket 1 × 200.00 = 200.00 VEJNING");
        }

        @Test
        void gardenerWithoutAdminCannotAddOrChangeLinesOfTheStatement() throws Exception {
            assertThat(add(gardenerBrowser, restaurantB, TODAY, "STATEMENT", "Bucket", 1, "200").statusCode())
                    .isEqualTo(403);
            String fromStatement = idOf(add(adminBrowser, restaurantB, TODAY, "STATEMENT", "Bucket", 1, "200"));

            assertThat(change(gardenerBrowser, fromStatement, restaurantB, "Bucket", 2, "200").statusCode())
                    .isEqualTo(403);
            assertThat(gardenerBrowser.delete(LINES + "/" + fromStatement).statusCode()).isEqualTo(403);
        }

        @Test
        void adminAddsChangesAndRemovesAnyLine() throws Exception {
            String fromVejning = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 1, "200"));
            String old = idOf(add(adminBrowser, restaurantB, "2030-01-20", "STATEMENT", "Wreath", 1, "150"));
            String future = idOf(add(adminBrowser, restaurantB, "2030-04-02", "VEJNING", "Eggs", 6, "3"));

            for (String id : List.of(fromVejning, old, future)) {
                assertThat(change(adminBrowser, id, restaurantA, "Changed", 2, "10").statusCode()).isEqualTo(200);
                assertThat(adminBrowser.delete(LINES + "/" + id).statusCode()).isEqualTo(204);
            }
        }

        @Test
        void gardenerWhoIsAlsoAdminChangesLinesFromAnyDay() throws Exception {
            BrowserSession both = loggedIn(colleague(Role.GARDENER, Role.ADMIN));

            String id = idOf(add(both, restaurantB, DAY_BEFORE_YESTERDAY, "VEJNING", "Bucket", 1, "200"));

            assertThat(change(both, id, restaurantB, "Bucket", 2, "200").statusCode()).isEqualTo(200);
        }

        @Test
        void notLoggedInIsUnauthorised() throws Exception {
            BrowserSession anonymous = new BrowserSession(port);

            assertThat(anonymous.get(LINES + "?day=" + TODAY).statusCode()).isEqualTo(401);
        }

        @Test
        void customerOrLineInAnotherOrganisationIsNotFound() throws Exception {
            String id = idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 1, "200"));
            BrowserSession other = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String otherRestaurant = idOf(other.post("/api/v1/customers", "{\"name\":\"Restaurant X\",\"invoiced\":true}"));

            assertThat(add(other, restaurantB, TODAY, "STATEMENT", "Bucket", 1, "200").statusCode()).isEqualTo(404);
            assertThat(change(other, id, otherRestaurant, "Bucket", 2, "200").statusCode()).isEqualTo(404);
            assertThat(other.delete(LINES + "/" + id).statusCode()).isEqualTo(404);
            assertThat(change(adminBrowser, id, otherRestaurant, "Bucket", 2, "200").statusCode()).isEqualTo(404);
            assertThat(add(adminBrowser, UUID.randomUUID().toString(), TODAY, "STATEMENT", "Bucket", 1, "1").statusCode())
                    .isEqualTo(404);
            assertThat(otherLines(statement(restaurantB, "2030-03"))).hasSize(1);
        }

        @Test
        void linesFromAnotherOrganisationAreNeverReturned() throws Exception {
            idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 1, "200"));
            BrowserSession other = loggedIn(testUsers.create("Other Admin", Role.ADMIN));

            assertThat(json.readTree(other.get(LINES + "?day=" + TODAY).body())).isEmpty();
        }
    }

    /** The lines are invoicing only: never in Overblik's totals or in the harvest record (US-OV-01, US-OV-05). */
    @Nested
    class NotInOverviewOrHarvestRecord {

        @Test
        void linesAreNotInTheOverviewTotals() throws Exception {
            weighing(restaurantB, "2030-03-04", 1_000, "40.00");
            String before = adminBrowser.get("/api/v1/overview/totals?from=2030-03-01&to=2030-03-31").body();

            idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 3, "200"));

            assertThat(adminBrowser.get("/api/v1/overview/totals?from=2030-03-01&to=2030-03-31").body())
                    .isEqualTo(before);
        }

        @Test
        void linesAreNotInTheHarvestRecord() throws Exception {
            weighing(restaurantB, "2030-03-04", 1_000, "40.00");
            String before = adminBrowser.get("/api/v1/overview/harvest-record?from=2030-03-01&to=2030-03-31").body();

            idOf(add(gardenerBrowser, restaurantB, TODAY, "VEJNING", "Bucket", 3, "200"));

            assertThat(adminBrowser.get("/api/v1/overview/harvest-record?from=2030-03-01&to=2030-03-31").body())
                    .isEqualTo(before);
        }
    }

    private HttpResponse<String> add(
            BrowserSession browser,
            String customerId,
            String day,
            String source,
            String text,
            int quantity,
            String unitPrice)
            throws Exception {
        return add(browser, UUID.randomUUID().toString(), customerId, day, source, text, quantity, unitPrice);
    }

    private HttpResponse<String> add(
            BrowserSession browser,
            String key,
            String customerId,
            String day,
            String source,
            String text,
            int quantity,
            String unitPrice)
            throws Exception {
        return browser.post(
                LINES,
                "{\"idempotencyKey\":\"" + key + "\",\"customerId\":\"" + customerId + "\",\"lineDate\":\"" + day
                        + "\",\"source\":\"" + source + "\",\"description\":\"" + text + "\",\"quantity\":" + quantity
                        + ",\"unitPrice\":" + unitPrice + "}");
    }

    private HttpResponse<String> change(
            BrowserSession browser, String id, String customerId, String text, int quantity, String unitPrice)
            throws Exception {
        return browser.put(
                LINES + "/" + id,
                "{\"customerId\":\"" + customerId + "\",\"description\":\"" + text + "\",\"quantity\":" + quantity
                        + ",\"unitPrice\":" + unitPrice + "}");
    }

    private List<String> idsOn(BrowserSession browser, String day) throws Exception {
        HttpResponse<String> response = browser.get(LINES + "?day=" + day);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        List<String> ids = new ArrayList<>();
        for (JsonNode line : json.readTree(response.body())) {
            ids.add(line.get("id").asString());
        }
        return ids;
    }

    private JsonNode statement(String customerId, String month) throws Exception {
        HttpResponse<String> response =
                adminBrowser.get("/api/v1/monthly-statements?customerId=" + customerId + "&month=" + month);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    /** The statement's lines without a weighing as «day text quantity × price = amount source». */
    private static List<String> otherLines(JsonNode statement) {
        List<String> lines = new ArrayList<>();
        for (JsonNode line : statement.get("unweighedLines")) {
            lines.add(line.get("day").asString() + " " + line.get("description").asString() + " "
                    + line.get("quantity").asInt() + " × " + amount(line.get("unitPrice").asString()).toPlainString()
                    + " = " + amount(line).toPlainString() + " " + line.get("source").asString());
        }
        return lines;
    }

    private static BigDecimal amount(JsonNode node) {
        return amount(node.get("amount").asString());
    }

    private static BigDecimal amount(String value) {
        return new BigDecimal(value).setScale(2);
    }

    private String detail(HttpResponse<String> response) throws Exception {
        return json.readTree(response.body()).get("detail").asString();
    }

    private int rows() {
        return jdbc.sql("SELECT count(*) FROM unweighed_line WHERE organisation_id = :organisation")
                .param("organisation", admin.getOrganisationId())
                .query(Integer.class)
                .single();
    }

    private String customer(String name, boolean invoiced) throws Exception {
        return idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"" + name + "\",\"invoiced\":" + invoiced + "}"));
    }

    private void weighing(String customerId, String day, int netGrams, String pricePerKg) {
        jdbc.sql("""
                        INSERT INTO weighing (organisation_id, crop_id, customer_id, weighed_on, container_count,
                            tare_grams_each, gross_grams, net_grams, price_per_kg, price_status, created_by,
                            created_at, source)
                        VALUES (:organisation, :crop, :customer, :day, 0, 0, :grams, :grams, :price, 'PRICED',
                            :user, now(), 'SCALE')
                        """)
                .param("organisation", admin.getOrganisationId())
                .param("crop", UUID.fromString(kale))
                .param("customer", UUID.fromString(customerId))
                .param("day", LocalDate.parse(day))
                .param("grams", netGrams)
                .param("price", new BigDecimal(pricePerKg))
                .param("user", admin.getId())
                .update();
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
