package dk.harvestadmin.deliveryfees;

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
import java.util.ArrayList;
import java.util.List;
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
 * US-PR-07 and US-MO-01 AC7 against the running application and a real PostgreSQL database, over
 * HTTP with cookies and CSRF tokens as from the web app. Roles and organisation scope follow
 * US-AU-04. All names and figures are made up.
 *
 * <p>Today is Monday 29 July 2030 in Danish time. Weighings on other days are inserted directly,
 * because the scale only takes today and yesterday.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, DeliveryFeeIntegrationTests.FixedClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class DeliveryFeeIntegrationTests {

    private static final String RATES = "/api/v1/delivery-fee-rates";
    private static final String FEES = "/api/v1/delivery-fees";
    private static final String TODAY = "2030-07-29";
    private static final String YESTERDAY = "2030-07-28";
    private static final String DAY_BEFORE_YESTERDAY = "2030-07-27";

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
    private BrowserSession gardenerBrowser;
    private String kale;
    private String restaurantA;
    private String restaurantB;
    private String farmShop;

    @BeforeEach
    void logInWithACropTwoRestaurantsWithTheFeeAndAFarmShop() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardenerBrowser = loggedIn(colleague(Role.GARDENER));
        String cabbages = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Cabbages\"}"));
        kale = idOf(adminBrowser.post("/api/v1/crops", "{\"name\":\"Kale\",\"categoryId\":\"" + cabbages + "\"}"));
        restaurantA = customer("Restaurant A", true, true);
        restaurantB = customer("Restaurant B", true, true);
        farmShop = customer("Farm Shop", false, false);
        rate("2030-01-01", "80.00");
    }

    /** AC1: an amount from a date is used for deliveries from that date, also when the fee is set later. */
    @Nested
    class AmountFromADate {

        @Test
        void deliveriesFromTheDateUseTheNewAmountAndEarlierKeepTheOld() throws Exception {
            weighing(restaurantB, "2030-03-10", 1_000, "40.00");
            weighing(restaurantB, "2030-03-20", 1_000, "40.00");
            setFee(adminBrowser, restaurantB, "2030-03-10");
            setFee(adminBrowser, restaurantB, "2030-03-20");

            rate("2030-03-15", "90.00");

            JsonNode march = statement(restaurantB, "2030-03");
            assertThat(feeLines(march)).containsExactly("2030-03-10 80.00", "2030-03-20 90.00");
            assertThat(amount(march.get("total"))).isEqualByComparingTo("250.00");
        }

        @Test
        void feeSetLaterUsesTheAmountValidOnTheDeliveryDay() throws Exception {
            weighing(restaurantB, "2030-03-10", 1_000, "40.00");
            rate("2030-03-15", "90.00");

            setFee(adminBrowser, restaurantB, "2030-03-10");

            assertThat(feeLines(statement(restaurantB, "2030-03"))).containsExactly("2030-03-10 80.00");
        }

        @Test
        void amountFromTheSameDateIsReplacedAndAllAmountsAreReturnedInDateOrder() throws Exception {
            rate("2030-06-01", "95.00");
            JsonNode rates = json.readTree(adminBrowser.put(RATES + "/2030-06-01", "{\"amount\":92.5}").body());

            assertThat(rates).hasSize(2);
            assertThat(rates.get(0).get("validFrom").asString()).isEqualTo("2030-01-01");
            assertThat(rates.get(1).get("validFrom").asString()).isEqualTo("2030-06-01");
            assertThat(new BigDecimal(rates.get(1).get("amount").asString())).isEqualByComparingTo("92.50");
            assertThat(json.readTree(adminBrowser.get(RATES).body())).hasSize(2);
        }

        @Test
        void negativeOrMissingAmountIsRejected() throws Exception {
            assertThat(adminBrowser.put(RATES + "/2030-06-01", "{\"amount\":-1}").statusCode()).isEqualTo(400);
            assertThat(adminBrowser.put(RATES + "/2030-06-01", "{}").statusCode()).isEqualTo(400);
            assertThat(adminBrowser.put(RATES + "/2030-06-01", "{\"amount\":1.005}").statusCode()).isEqualTo(400);
            assertThat(adminBrowser.put(RATES + "/not-a-day", "{\"amount\":1}").statusCode()).isEqualTo(400);
        }

        @Test
        void dayBeforeTheFirstAmountCannotGetTheFee() throws Exception {
            weighing(restaurantB, "2029-12-10", 1_000, "40.00");

            HttpResponse<String> response = adminBrowser.put(feePath(restaurantB, "2029-12-10"), "");

            assertThat(response.statusCode()).isEqualTo(409);
            assertThat(detail(response)).isEqualTo(DeliveryFeeService.NO_AMOUNT);
            JsonNode day = statement(restaurantB, "2029-12").get("deliveryDays").get(0);
            assertThat(day.get("feeSet").asBoolean()).isFalse();
            assertThat(day.has("amount")).isFalse();
        }
    }

    /** AC2: the gardener sets the fee for a customer and today in Vejning, and it is on the statement. */
    @Nested
    class Vejning {

        @Test
        void gardenerSetsFeeForTodayAndItAppearsOnTheStatement() throws Exception {
            weighing(restaurantB, TODAY, 1_000, "40.00");

            assertThat(gardenerBrowser.put(feePath(restaurantB, TODAY), "").statusCode()).isEqualTo(204);

            assertThat(customersWithFee(gardenerBrowser, TODAY)).containsExactly(restaurantB);
            JsonNode july = statement(restaurantB, "2030-07");
            assertThat(feeLines(july)).containsExactly(TODAY + " 80.00");
            assertThat(amount(july.get("total"))).isEqualByComparingTo("120.00");
        }

        @Test
        void feeCanBeSetBeforeTheFirstWeighingOfTheDay() throws Exception {
            assertThat(gardenerBrowser.put(feePath(restaurantB, TODAY), "").statusCode()).isEqualTo(204);
            assertThat(feeLines(statement(restaurantB, "2030-07"))).isEmpty();

            weighing(restaurantB, TODAY, 1_000, "40.00");

            assertThat(feeLines(statement(restaurantB, "2030-07"))).containsExactly(TODAY + " 80.00");
        }

        @Test
        void settingTheFeeTwiceGivesOneFee() throws Exception {
            weighing(restaurantB, TODAY, 1_000, "40.00");

            setFee(gardenerBrowser, restaurantB, TODAY);
            setFee(gardenerBrowser, restaurantB, TODAY);

            assertThat(feeLines(statement(restaurantB, "2030-07"))).hasSize(1);
            assertThat(feeRows(restaurantB, TODAY)).isEqualTo(1);
        }

        @Test
        void feeForOneCustomerIsNotOnAnotherCustomersStatement() throws Exception {
            weighing(restaurantA, TODAY, 1_000, "40.00");
            weighing(restaurantB, TODAY, 1_000, "40.00");

            setFee(gardenerBrowser, restaurantB, TODAY);

            assertThat(feeLines(statement(restaurantA, "2030-07"))).isEmpty();
            assertThat(customersWithFee(gardenerBrowser, TODAY)).containsExactly(restaurantB);
        }
    }

    /** AC3: the statement lists each day with weighings, ticked when the fee is set, and a day can be ticked. */
    @Nested
    class StatementDeliveryDays {

        @Test
        void statementListsEachDayWithWeighingsTickedWhenTheFeeIsSet() throws Exception {
            weighing(restaurantB, "2030-03-04", 1_000, "40.00");
            weighing(restaurantB, "2030-03-04", 500, "40.00");
            weighing(restaurantB, "2030-03-11", 1_000, "40.00");
            weighing(restaurantA, "2030-03-12", 1_000, "40.00");
            setFee(adminBrowser, restaurantB, "2030-03-11");

            JsonNode days = statement(restaurantB, "2030-03").get("deliveryDays");

            assertThat(days).hasSize(2);
            assertThat(days.get(0).get("day").asString()).isEqualTo("2030-03-04");
            assertThat(days.get(0).get("feeSet").asBoolean()).isFalse();
            assertThat(new BigDecimal(days.get(0).get("amount").asString())).isEqualByComparingTo("80.00");
            assertThat(days.get(1).get("day").asString()).isEqualTo("2030-03-11");
            assertThat(days.get(1).get("feeSet").asBoolean()).isTrue();
        }

        @Test
        void adminTicksAForgottenDayAndTheFeeAppears() throws Exception {
            weighing(restaurantB, "2030-03-04", 1_000, "40.00");

            assertThat(adminBrowser.put(feePath(restaurantB, "2030-03-04"), "").statusCode()).isEqualTo(204);

            JsonNode march = statement(restaurantB, "2030-03");
            assertThat(feeLines(march)).containsExactly("2030-03-04 80.00");
            assertThat(march.get("deliveryDays").get(0).get("feeSet").asBoolean()).isTrue();
        }
    }

    /** AC4: unticking on the statement, or turning the switch off in Vejning, removes the fee. */
    @Nested
    class Removing {

        @Test
        void untickingOnTheStatementRemovesTheFee() throws Exception {
            weighing(restaurantB, "2030-03-04", 1_000, "40.00");
            setFee(adminBrowser, restaurantB, "2030-03-04");

            assertThat(adminBrowser.delete(feePath(restaurantB, "2030-03-04")).statusCode()).isEqualTo(204);

            JsonNode march = statement(restaurantB, "2030-03");
            assertThat(feeLines(march)).isEmpty();
            assertThat(march.get("deliveryDays").get(0).get("feeSet").asBoolean()).isFalse();
            assertThat(amount(march.get("total"))).isEqualByComparingTo("40.00");
        }

        @Test
        void turningTheSwitchOffInVejningRemovesTheFeeAndKeepsTheRegistration() throws Exception {
            weighing(restaurantB, TODAY, 1_000, "40.00");
            setFee(gardenerBrowser, restaurantB, TODAY);

            assertThat(gardenerBrowser.delete(feePath(restaurantB, TODAY)).statusCode()).isEqualTo(204);

            assertThat(feeLines(statement(restaurantB, "2030-07"))).isEmpty();
            assertThat(customersWithFee(gardenerBrowser, TODAY)).isEmpty();
            // Retention: the removed fee stays as deleted, and setting it again creates a new row.
            setFee(gardenerBrowser, restaurantB, TODAY);
            assertThat(feeRows(restaurantB, TODAY)).isEqualTo(2);
            assertThat(feeLines(statement(restaurantB, "2030-07"))).hasSize(1);
        }

        @Test
        void removingAFeeThatIsNotSetChangesNothing() throws Exception {
            assertThat(gardenerBrowser.delete(feePath(restaurantB, TODAY)).statusCode()).isEqualTo(204);
        }
    }

    /** AC5: the fee is per delivery, one per day however many weighings the day has. */
    @Nested
    class PerDelivery {

        @Test
        void feeIsChargedOncePerDeliveryDay() throws Exception {
            weighing(restaurantB, "2030-03-04", 1_000, "40.00");
            weighing(restaurantB, "2030-03-04", 2_000, "40.00");
            weighing(restaurantB, "2030-03-04", 3_000, "40.00");
            weighing(restaurantB, "2030-03-11", 1_000, "40.00");
            setFee(adminBrowser, restaurantB, "2030-03-04");
            setFee(adminBrowser, restaurantB, "2030-03-11");

            JsonNode march = statement(restaurantB, "2030-03");

            assertThat(feeLines(march)).containsExactly("2030-03-04 80.00", "2030-03-11 80.00");
            assertThat(march.get("total").get("deliveryFees").asInt()).isEqualTo(2);
            assertThat(new BigDecimal(march.get("total").get("deliveryFeeAmount").asString()))
                    .isEqualByComparingTo("160.00");
        }

        /** US-MO-01 AC7 and AC4: the crop lines and the delivery fee lines add up to the total. */
        @Test
        void cropLinesAndDeliveryFeeLinesAddUpToTheTotal() throws Exception {
            weighing(restaurantB, "2030-03-02", 333, "12.50");
            weighing(restaurantB, "2030-03-03", 555, "10.01");
            rate("2030-03-03", "75.55");
            setFee(adminBrowser, restaurantB, "2030-03-02");
            setFee(adminBrowser, restaurantB, "2030-03-03");

            JsonNode march = statement(restaurantB, "2030-03");

            BigDecimal sum = BigDecimal.ZERO;
            for (JsonNode line : march.get("lines")) {
                sum = sum.add(amount(line));
            }
            for (JsonNode line : march.get("deliveryFeeLines")) {
                sum = sum.add(amount(line));
            }
            // 4.16 + 5.56 for the kale, 80.00 + 75.55 in fees.
            assertThat(amount(march.get("total"))).isEqualByComparingTo(sum).isEqualByComparingTo("165.27");
            assertThat(march.get("total").get("netGrams").asLong()).isEqualTo(888);
        }
    }

    /** AC6 and US-AU-04: roles, days and organisation scope. */
    @Nested
    class Access {

        @Test
        void kitchenAndGardenerWithoutAdminCannotChangeOrReadTheAmount() throws Exception {
            for (BrowserSession browser : List.of(loggedIn(colleague(Role.KITCHEN)), gardenerBrowser)) {
                assertThat(browser.put(RATES + "/2030-08-01", "{\"amount\":100}").statusCode()).isEqualTo(403);
                assertThat(browser.get(RATES).statusCode()).isEqualTo(403);
            }
            assertThat(json.readTree(adminBrowser.get(RATES).body())).hasSize(1);
        }

        @Test
        void kitchenCannotSetRemoveOrReadTheFee() throws Exception {
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(kitchen.put(feePath(restaurantB, TODAY), "").statusCode()).isEqualTo(403);
            assertThat(kitchen.delete(feePath(restaurantB, TODAY)).statusCode()).isEqualTo(403);
            assertThat(kitchen.get(FEES + "?day=" + TODAY).statusCode()).isEqualTo(403);
        }

        @Test
        void gardenerWithoutAdminCanSetAndRemoveTheFeeForTodayAndYesterday() throws Exception {
            for (String day : List.of(TODAY, YESTERDAY)) {
                assertThat(gardenerBrowser.put(feePath(restaurantB, day), "").statusCode()).isEqualTo(204);
                assertThat(gardenerBrowser.delete(feePath(restaurantB, day)).statusCode()).isEqualTo(204);
            }
        }

        @Test
        void gardenerWithoutAdminCannotSetOrRemoveTheFeeForOtherDays() throws Exception {
            setFee(adminBrowser, restaurantB, DAY_BEFORE_YESTERDAY);

            for (String day : List.of(DAY_BEFORE_YESTERDAY, "2030-07-30")) {
                assertThat(gardenerBrowser.put(feePath(restaurantB, day), "").statusCode()).isEqualTo(403);
                assertThat(gardenerBrowser.delete(feePath(restaurantB, day)).statusCode()).isEqualTo(403);
            }
            assertThat(customersWithFee(adminBrowser, DAY_BEFORE_YESTERDAY)).containsExactly(restaurantB);
        }

        @Test
        void adminCanSetAndRemoveTheFeeForAnyDay() throws Exception {
            for (String day : List.of("2030-03-04", DAY_BEFORE_YESTERDAY, "2030-08-15")) {
                assertThat(adminBrowser.put(feePath(restaurantB, day), "").statusCode()).isEqualTo(204);
                assertThat(adminBrowser.delete(feePath(restaurantB, day)).statusCode()).isEqualTo(204);
            }
        }

        @Test
        void gardenerWhoIsAlsoAdminCanSetTheFeeForAnyDay() throws Exception {
            BrowserSession both = loggedIn(colleague(Role.GARDENER, Role.ADMIN));

            assertThat(both.put(feePath(restaurantB, DAY_BEFORE_YESTERDAY), "").statusCode()).isEqualTo(204);
        }

        @Test
        void notLoggedInIsUnauthorised() throws Exception {
            BrowserSession anonymous = new BrowserSession(port);

            assertThat(anonymous.get(RATES).statusCode()).isEqualTo(401);
            assertThat(anonymous.get(FEES + "?day=" + TODAY).statusCode()).isEqualTo(401);
        }

        @Test
        void customerInAnotherOrganisationIsNotFound() throws Exception {
            BrowserSession other = loggedIn(testUsers.create("Other Admin", Role.ADMIN));

            assertThat(other.put(feePath(restaurantB, TODAY), "").statusCode()).isEqualTo(404);
            assertThat(other.delete(feePath(restaurantB, TODAY)).statusCode()).isEqualTo(404);
            assertThat(adminBrowser.put(feePath(UUID.randomUUID().toString(), TODAY), "").statusCode())
                    .isEqualTo(404);
        }

        @Test
        void otherOrganisationsAmountAndFeesAreNeverReturned() throws Exception {
            setFee(gardenerBrowser, restaurantB, TODAY);
            BrowserSession other = loggedIn(testUsers.create("Other Admin", Role.ADMIN));

            assertThat(json.readTree(other.get(RATES).body())).isEmpty();
            assertThat(json.readTree(other.get(FEES + "?day=" + TODAY).body())).isEmpty();
            assertThat(other.put(RATES + "/2030-01-01", "{\"amount\":10}").statusCode()).isEqualTo(200);
            assertThat(amount(json.readTree(adminBrowser.get(RATES).body()).get(0))).isEqualByComparingTo("80.00");
        }
    }

    /** AC7: a ticked day whose weighings are all deleted no longer counts. */
    @Nested
    class DeletedWeighings {

        @Test
        void deletingTheLastWeighingOfTheDayRemovesTheFeeFromTheStatement() throws Exception {
            String first = weighing(restaurantB, "2030-03-04", 1_000, "40.00");
            String last = weighing(restaurantB, "2030-03-04", 500, "40.00");
            setFee(adminBrowser, restaurantB, "2030-03-04");

            assertThat(adminBrowser.delete("/api/v1/weighings/" + first).statusCode()).isEqualTo(204);
            assertThat(feeLines(statement(restaurantB, "2030-03"))).hasSize(1);

            assertThat(adminBrowser.delete("/api/v1/weighings/" + last).statusCode()).isEqualTo(204);

            JsonNode march = statement(restaurantB, "2030-03");
            assertThat(feeLines(march)).isEmpty();
            assertThat(march.get("deliveryDays")).isEmpty();
            assertThat(amount(march.get("total"))).isEqualByComparingTo("0.00");
        }

        @Test
        void restoringTheWeighingBringsTheFeeBack() throws Exception {
            String only = weighing(restaurantB, "2030-03-04", 1_000, "40.00");
            setFee(adminBrowser, restaurantB, "2030-03-04");
            assertThat(adminBrowser.delete("/api/v1/weighings/" + only).statusCode()).isEqualTo(204);

            assertThat(adminBrowser.post("/api/v1/weighings/" + only + "/restore", "").statusCode()).isEqualTo(200);

            assertThat(feeLines(statement(restaurantB, "2030-03"))).containsExactly("2030-03-04 80.00");
        }
    }

    /** AC8: the switch «Kan få leveringsgebyr» on the customer. */
    @Nested
    class CustomerSwitch {

        @Test
        void adminTurnsTheSwitchOnWhenCreatingAndEditing() throws Exception {
            String restaurantC = customer("Restaurant C", true, false);
            assertThat(customerNode(restaurantC).get("deliveryFeeApplies").asBoolean()).isFalse();

            HttpResponse<String> changed = adminBrowser.put(
                    "/api/v1/customers/" + restaurantC,
                    "{\"name\":\"Restaurant C\",\"invoiced\":true,\"deliveryFeeApplies\":true}");

            assertThat(changed.statusCode()).isEqualTo(200);
            assertThat(json.readTree(changed.body()).get("deliveryFeeApplies").asBoolean()).isTrue();
            assertThat(customerNode(restaurantB).get("deliveryFeeApplies").asBoolean()).isTrue();
        }

        @Test
        void changeWithoutTheSwitchKeepsIt() throws Exception {
            adminBrowser.put("/api/v1/customers/" + restaurantB, "{\"name\":\"Restaurant B2\",\"invoiced\":true}");

            assertThat(customerNode(restaurantB).get("deliveryFeeApplies").asBoolean()).isTrue();
        }

        @Test
        void customerWithoutTheSwitchCannotGetTheFee() throws Exception {
            String restaurantC = customer("Restaurant C", true, false);

            HttpResponse<String> response = gardenerBrowser.put(feePath(restaurantC, TODAY), "");

            assertThat(response.statusCode()).isEqualTo(409);
            assertThat(detail(response)).isEqualTo(DeliveryFeeService.NOT_CHARGEABLE);
        }

        @Test
        void customerNotInvoicedCannotGetTheFee() throws Exception {
            String shopWithSwitch = customer("Farm Shop B", false, true);

            assertThat(gardenerBrowser.put(feePath(shopWithSwitch, TODAY), "").statusCode()).isEqualTo(409);
            assertThat(gardenerBrowser.put(feePath(farmShop, TODAY), "").statusCode()).isEqualTo(409);
        }

        @Test
        void customerWithoutTheSwitchHasNoDeliveryDaysAndNoFeeOnTheStatement() throws Exception {
            weighing(restaurantB, "2030-03-04", 1_000, "40.00");
            setFee(adminBrowser, restaurantB, "2030-03-04");

            adminBrowser.put(
                    "/api/v1/customers/" + restaurantB,
                    "{\"name\":\"Restaurant B\",\"invoiced\":true,\"deliveryFeeApplies\":false}");

            JsonNode march = statement(restaurantB, "2030-03");
            assertThat(march.get("deliveryDays")).isEmpty();
            assertThat(march.get("deliveryFeeLines")).isEmpty();
            assertThat(amount(march.get("total"))).isEqualByComparingTo("40.00");
            // The amount stays in the organisation's settings.
            assertThat(json.readTree(adminBrowser.get(RATES).body())).hasSize(1);
        }
    }

    private void rate(String validFrom, String amount) throws Exception {
        HttpResponse<String> response = adminBrowser.put(RATES + "/" + validFrom, "{\"amount\":" + amount + "}");
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
    }

    private static String feePath(String customerId, String day) {
        return FEES + "/" + customerId + "/" + day;
    }

    private void setFee(BrowserSession browser, String customerId, String day) throws Exception {
        HttpResponse<String> response = browser.put(feePath(customerId, day), "");
        assertThat(response.statusCode()).as(response.body()).isEqualTo(204);
    }

    private List<String> customersWithFee(BrowserSession browser, String day) throws Exception {
        List<String> ids = new ArrayList<>();
        for (JsonNode fee : json.readTree(browser.get(FEES + "?day=" + day).body())) {
            assertThat(fee.get("deliveredOn").asString()).isEqualTo(day);
            ids.add(fee.get("customerId").asString());
        }
        return ids;
    }

    private JsonNode statement(String customerId, String month) throws Exception {
        HttpResponse<String> response =
                adminBrowser.get("/api/v1/monthly-statements?customerId=" + customerId + "&month=" + month);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    /** The delivery fee lines as «day amount». */
    private static List<String> feeLines(JsonNode statement) {
        List<String> lines = new ArrayList<>();
        for (JsonNode line : statement.get("deliveryFeeLines")) {
            lines.add(line.get("day").asString() + " " + amount(line).setScale(2).toPlainString());
        }
        return lines;
    }

    private static BigDecimal amount(JsonNode node) {
        return new BigDecimal(node.get("amount").asString());
    }

    private String detail(HttpResponse<String> response) throws Exception {
        return json.readTree(response.body()).get("detail").asString();
    }

    private JsonNode customerNode(String id) throws Exception {
        for (JsonNode customer : json.readTree(adminBrowser.get("/api/v1/customers").body())) {
            if (customer.get("id").asString().equals(id)) {
                return customer;
            }
        }
        throw new AssertionError("No customer " + id);
    }

    private int feeRows(String customerId, String day) {
        return jdbc.sql("SELECT count(*) FROM delivery_fee WHERE customer_id = :customer AND delivered_on = :day")
                .param("customer", UUID.fromString(customerId))
                .param("day", LocalDate.parse(day))
                .query(Integer.class)
                .single();
    }

    private String customer(String name, boolean invoiced, boolean deliveryFeeApplies) throws Exception {
        return idOf(adminBrowser.post(
                "/api/v1/customers",
                "{\"name\":\"" + name + "\",\"invoiced\":" + invoiced + ",\"deliveryFeeApplies\":" + deliveryFeeApplies
                        + "}"));
    }

    private String weighing(String customerId, String day, int netGrams, String pricePerKg) {
        return jdbc.sql("""
                        INSERT INTO weighing (organisation_id, crop_id, customer_id, weighed_on, container_count,
                            tare_grams_each, gross_grams, net_grams, price_per_kg, price_status, created_by,
                            created_at, source)
                        VALUES (:organisation, :crop, :customer, :day, 0, 0, :grams, :grams, :price, 'PRICED',
                            :user, now(), 'SCALE')
                        RETURNING id
                        """)
                .param("organisation", admin.getOrganisationId())
                .param("crop", UUID.fromString(kale))
                .param("customer", UUID.fromString(customerId))
                .param("day", LocalDate.parse(day))
                .param("grams", netGrams)
                .param("price", new BigDecimal(pricePerKg))
                .param("user", admin.getId())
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
