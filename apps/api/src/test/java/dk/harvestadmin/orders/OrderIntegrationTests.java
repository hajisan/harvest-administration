package dk.harvestadmin.orders;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.FixedTime;
import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;

/**
 * US-BE-01 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 *
 * <p>Today is Wednesday 31 July 2030 in Danish time. Week 31 runs from Monday 29 July, so Monday
 * and Tuesday are over, and Wednesday to Saturday are open. Week 31 has a plan of 4 × "Crate" of
 * "Spinach", and "Half crate" counts as ½ "Crate".
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@FixedTime(OrderIntegrationTests.WEDNESDAY + "T08:00:00Z")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class OrderIntegrationTests {

    private static final String WEEK_31 = "/api/v1/orders/weeks/2030/31";
    private static final String MONDAY = "2030-07-29";
    private static final String TUESDAY = "2030-07-30";
    static final String WEDNESDAY = "2030-07-31";
    private static final String THURSDAY = "2030-08-01";
    private static final String SATURDAY = "2030-08-03";
    private static final String SUNDAY = "2030-08-04";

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
    private BrowserSession kitchenA;
    private BrowserSession kitchenB;
    private String restaurantA;
    private String restaurantB;
    private String crate;
    private String halfCrate;
    private String bucket;
    private String tub;
    private String spinach;
    private String plan;
    private String spinachItem;

    @BeforeEach
    void planWeek31WithSpinachAndLinkTwoKitchens() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardenerBrowser = loggedIn(colleague("Test Gardener", Role.GARDENER));
        restaurantA = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant A\",\"invoiced\":true}"));
        restaurantB = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant B\",\"invoiced\":true}"));
        kitchenA = loggedIn(kitchenOf(restaurantA, "Kitchen A"));
        kitchenB = loggedIn(kitchenOf(restaurantB, "Kitchen B"));

        crate = container("Crate", "CRATE", null);
        halfCrate = container("Half crate", "LOW_CRATE", crate);
        bucket = container("Bucket", "BUCKET", null);
        tub = container("Tub", "TUB", null);
        String leaves = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        spinach = crop(adminBrowser, leaves, "Spinach", crate, halfCrate, bucket);

        plan = idOf(gardenerBrowser.post("/api/v1/harvest-plans", "{\"isoYear\":2030,\"isoWeek\":31}"));
        spinachItem = planItem(spinach, "IN_SEASON", 4, crate, "Ask about the small leaves");
    }

    /** AC1, AC10 and AC12: the week grid with both kitchens' lines and what is left. */
    @Nested
    class Week {

        /** AC1. */
        @Test
        void kitchenSeesTheWeekGridWithStatusPriceAndBothKitchensLines() throws Exception {
            price(spinach, 31, "40.00");
            save(kitchenA, spinachItem, WEDNESDAY, lineJson(null, 2, crate, null));
            save(kitchenB, spinachItem, THURSDAY, lineJson(null, 1, halfCrate, null));

            JsonNode week = week(kitchenA, WEEK_31);

            assertThat(week.get("hasPlan").asBoolean()).isTrue();
            assertThat(week.get("closed").asBoolean()).isFalse();
            assertThat(week.get("customerId").asString()).isEqualTo(restaurantA);
            JsonNode row = onlyCrop(week);
            assertThat(row.get("cropId").asString()).isEqualTo(spinach);
            assertThat(row.get("status").asString()).isEqualTo("IN_SEASON");
            assertThat(row.get("prices").get(2).get("pricePerKg").decimalValue()).isEqualByComparingTo("40.00");
            assertThat(row.get("note").asString()).isEqualTo("Ask about the small leaves");
            assertThat(row.get("planContainerCount").asInt()).isEqualTo(4);
            assertThat(row.get("planContainerId").asString()).isEqualTo(crate);
            assertThat(row.get("orderable").asBoolean()).isTrue();
            assertThat(customersOf(row.get("lines"))).containsExactly(restaurantA, restaurantB);
            assertThat(row.get("lines").get(1).get("deliveryDate").asString()).isEqualTo(THURSDAY);
        }

        /** Monday to Saturday, open from today onwards (decided on US-BE-01). */
        @Test
        void theWeekHasMondayToSaturdayAndOnlyTodayOnwardsIsOpen() throws Exception {
            JsonNode days = week(kitchenA, WEEK_31).get("days");

            assertThat(days).hasSize(6);
            assertThat(days.get(0).get("date").asString()).isEqualTo(MONDAY);
            assertThat(days.get(5).get("date").asString()).isEqualTo(SATURDAY);
            List<Boolean> open = new ArrayList<>();
            days.forEach(day -> open.add(day.get("open").asBoolean()));
            assertThat(open).containsExactly(false, false, true, true, true, true);
        }

        /** AC10 and AC12: both kitchens' lines count, converted to the plan's container. */
        @Test
        void fourCratesMinusTwoCratesAndAHalfCrateLeavesOneAndAHalf() throws Exception {
            save(kitchenA, spinachItem, WEDNESDAY, lineJson(null, 2, crate, null));
            save(kitchenB, spinachItem, THURSDAY, lineJson(null, 1, halfCrate, null));

            JsonNode left = onlyCrop(week(kitchenA, WEEK_31)).get("left");

            assertThat(left.get("numerator").asLong()).isEqualTo(3);
            assertThat(left.get("denominator").asLong()).isEqualTo(2);
        }

        /** AC12. */
        @Test
        void aLineInAContainerThatDoesNotCountAsThePlansIsNotSubtracted() throws Exception {
            save(kitchenA, spinachItem, WEDNESDAY, lineJson(null, 3, bucket, null));

            JsonNode left = onlyCrop(week(kitchenA, WEEK_31)).get("left");

            assertThat(left.get("numerator").asLong()).isEqualTo(4);
            assertThat(left.get("denominator").asLong()).isEqualTo(1);
        }

        @Test
        void aWeekWithoutAPlanHasNoCrops() throws Exception {
            JsonNode week = week(kitchenA, "/api/v1/orders/weeks/2030/32");

            assertThat(week.get("hasPlan").asBoolean()).isFalse();
            assertThat(week.get("crops")).isEmpty();
            assertThat(week.get("days")).hasSize(6);
        }

        @Test
        void aWeekThatIsOverIsClosedOnEveryDay() throws Exception {
            JsonNode week = week(kitchenA, "/api/v1/orders/weeks/2030/30");

            assertThat(week.get("closed").asBoolean()).isTrue();
            week.get("days").forEach(day -> assertThat(day.get("open").asBoolean()).isFalse());
        }

        @Test
        void aWeekThatDoesNotExistInTheYearIsRejected() throws Exception {
            assertThat(kitchenA.get("/api/v1/orders/weeks/2030/53").statusCode()).isEqualTo(400);
        }

        /** Decided on US-BE-01: changing the plan's container keeps the lines, and "left" follows. */
        @Test
        void changingThePlansContainerKeepsTheLinesAndRecountsWhatIsLeft() throws Exception {
            save(kitchenA, spinachItem, WEDNESDAY, lineJson(null, 1, halfCrate, null));

            HttpResponse<String> changed = gardenerBrowser.patch(
                    item(spinachItem), itemJson("IN_SEASON", 6, halfCrate, null));
            assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);

            JsonNode row = onlyCrop(week(kitchenA, WEEK_31));
            assertThat(row.get("lines").get(0).get("containerId").asString()).isEqualTo(halfCrate);
            assertThat(row.get("left").get("numerator").asLong()).isEqualTo(5);
            assertThat(row.get("left").get("denominator").asLong()).isEqualTo(1);
        }
    }

    /** AC2 to AC5, AC8 and AC11: ordering in a cell. */
    @Nested
    class Ordering {

        /** AC2 and AC5. */
        @Test
        void kitchenOrdersNumberTimesContainerForADayForItsOwnCustomer() throws Exception {
            JsonNode row = save(kitchenA, spinachItem, THURSDAY, lineJson(null, 2, crate, null));

            JsonNode line = row.get("lines").get(0);
            assertThat(line.get("customerId").asString()).isEqualTo(restaurantA);
            assertThat(line.get("deliveryDate").asString()).isEqualTo(THURSDAY);
            assertThat(line.get("containerCount").asInt()).isEqualTo(2);
            assertThat(line.get("containerId").asString()).isEqualTo(crate);
            assertThat(onlyCrop(week(kitchenA, WEEK_31)).get("lines")).hasSize(1);
            assertThat(jdbc.sql("SELECT entered_by FROM order_line WHERE id = ?")
                            .param(UUID.fromString(line.get("id").asString()))
                            .query(UUID.class)
                            .single())
                    .isNotNull();
        }

        /** AC11: two containers in one cell, or two lines with the same container and each its own note. */
        @Test
        void twoLinesInOneCellAreBothStored() throws Exception {
            JsonNode mixed = save(
                    kitchenA, spinachItem, THURSDAY, lineJson(null, 2, crate, null), lineJson(null, 1, halfCrate, null));
            JsonNode sameContainer = save(
                    kitchenA,
                    spinachItem,
                    SATURDAY,
                    lineJson(null, 1, crate, "Small leaves"),
                    lineJson(null, 1, crate, "Large leaves"));

            assertThat(mixed.get("lines")).hasSize(2);
            assertThat(sameContainer.get("lines")).hasSize(4);
            assertThat(sameContainer.get("lines").get(2).get("note").asString()).isEqualTo("Small leaves");
            assertThat(sameContainer.get("lines").get(3).get("note").asString()).isEqualTo("Large leaves");
        }

        /** AC3: more than the plan is allowed, with a note about the agreement, and shown as below zero. */
        @Test
        void orderingAboveThePlanIsAllowedAndMarkedAsAbove() throws Exception {
            JsonNode row = save(
                    kitchenA, spinachItem, THURSDAY, lineJson(null, 5, crate, "Agreed with the head gardener"));

            assertThat(row.get("left").get("numerator").asLong()).isEqualTo(-1);
            assertThat(row.get("lines").get(0).get("note").asString()).isEqualTo("Agreed with the head gardener");
        }

        /** AC8. */
        @Test
        void aNoteOnALineIsSaved() throws Exception {
            JsonNode row = save(kitchenA, spinachItem, THURSDAY, lineJson(null, 1, crate, "Only the small leaves"));

            assertThat(jdbc.sql("SELECT note FROM order_line WHERE id = ?")
                            .param(UUID.fromString(row.get("lines").get(0).get("id").asString()))
                            .query(String.class)
                            .single())
                    .isEqualTo("Only the small leaves");
        }

        /** AC4. */
        @Test
        void onlyTheCropsContainersCanBeChosen() throws Exception {
            HttpResponse<String> response = put(kitchenA, spinachItem, THURSDAY, lineJson(null, 1, tub, null));

            assertThat(response.statusCode()).isEqualTo(400);
            assertThat(detail(response)).isEqualTo(OrderService.CONTAINER_NOT_FOR_CROP);
            assertThat(onlyCrop(week(kitchenA, WEEK_31)).get("lines")).isEmpty();
        }

        @Test
        void aLineIsChangedByItsIdAndCancelledWhenLeftOut() throws Exception {
            String lineId =
                    save(kitchenA, spinachItem, THURSDAY, lineJson(null, 1, crate, null)).get("lines").get(0).get("id").asString();

            JsonNode changed = save(kitchenA, spinachItem, THURSDAY, lineJson(lineId, 3, halfCrate, "More"));
            assertThat(changed.get("lines").get(0).get("id").asString()).isEqualTo(lineId);
            assertThat(changed.get("lines").get(0).get("containerCount").asInt()).isEqualTo(3);

            JsonNode cancelled = save(kitchenA, spinachItem, THURSDAY);
            assertThat(cancelled.get("lines")).isEmpty();
            assertThat(jdbc.sql("SELECT deleted_at IS NOT NULL AND deleted_by IS NOT NULL FROM order_line WHERE id = ?")
                            .param(UUID.fromString(lineId))
                            .query(Boolean.class)
                            .single())
                    .as("an order is a registration and is kept, marked deleted")
                    .isTrue();
        }

        /** Decided on US-BE-01: earlier days are read-only, and Sunday is no order day. */
        @Test
        void daysBeforeTodaySundaysAndOtherWeeksCannotBeOrdered() throws Exception {
            HttpResponse<String> tuesday = put(kitchenA, spinachItem, TUESDAY, lineJson(null, 1, crate, null));
            HttpResponse<String> sunday = put(kitchenA, spinachItem, SUNDAY, lineJson(null, 1, crate, null));
            HttpResponse<String> nextWeek = put(kitchenA, spinachItem, "2030-08-05", lineJson(null, 1, crate, null));

            assertThat(tuesday.statusCode()).isEqualTo(409);
            assertThat(detail(tuesday)).isEqualTo(OrderWindow.DAY_CLOSED);
            assertThat(sunday.statusCode()).isEqualTo(400);
            assertThat(detail(sunday)).isEqualTo(OrderWindow.NOT_AN_ORDER_DAY);
            assertThat(nextWeek.statusCode()).isEqualTo(400);
            assertThat(onlyCrop(week(kitchenA, WEEK_31)).get("lines")).isEmpty();
        }

        /** Decided on US-BE-01: Pause and Slut keep their lines, which can be cancelled but not changed. */
        @ParameterizedTest
        @ValueSource(strings = {"PAUSE", "FINISHED"})
        void aPausedOrFinishedCropCannotBeOrderedOrChangedButItsLinesCanBeCancelled(String status) throws Exception {
            String lineId =
                    save(kitchenA, spinachItem, THURSDAY, lineJson(null, 2, crate, null)).get("lines").get(0).get("id").asString();
            assertThat(gardenerBrowser.patch(item(spinachItem), itemJson(status, 4, crate, null)).statusCode())
                    .isEqualTo(200);

            JsonNode row = onlyCrop(week(kitchenA, WEEK_31));
            assertThat(row.get("orderable").asBoolean()).isFalse();
            assertThat(row.get("lines")).hasSize(1);

            HttpResponse<String> added = put(
                    kitchenA, spinachItem, THURSDAY, lineJson(lineId, 2, crate, null), lineJson(null, 1, crate, null));
            HttpResponse<String> changed = put(kitchenA, spinachItem, THURSDAY, lineJson(lineId, 3, crate, null));
            HttpResponse<String> unchanged = put(kitchenA, spinachItem, THURSDAY, lineJson(lineId, 2, crate, null));
            assertThat(added.statusCode()).isEqualTo(409);
            assertThat(detail(added)).isEqualTo(OrderService.NOT_ORDERABLE);
            assertThat(changed.statusCode()).isEqualTo(409);
            assertThat(unchanged.statusCode()).isEqualTo(200);

            assertThat(save(kitchenA, spinachItem, THURSDAY).get("lines")).isEmpty();
        }

        /** Decided on US-BE-01: a crop with orders stays on the plan, and is set to Slut instead. */
        @Test
        void aCropWithOrdersCannotBeRemovedFromThePlan() throws Exception {
            save(kitchenA, spinachItem, THURSDAY, lineJson(null, 1, crate, null));

            HttpResponse<String> removed = gardenerBrowser.delete(item(spinachItem));

            assertThat(removed.statusCode()).isEqualTo(409);
            assertThat(detail(removed)).isEqualTo("The crop has orders. Set it to FINISHED instead");

            save(kitchenA, spinachItem, THURSDAY);
            assertThat(gardenerBrowser.delete(item(spinachItem)).statusCode()).isEqualTo(204);
        }
    }

    /** AC6, AC7 and AC15, and US-AU-04. */
    @Nested
    class Access {

        /** AC6. */
        @Test
        void kitchenCannotOrderForAnotherCustomer() throws Exception {
            HttpResponse<String> response = kitchenA.put(
                    cell(spinachItem, THURSDAY),
                    "{\"customerId\":\"" + restaurantB + "\",\"lines\":[" + lineJson(null, 1, crate, null) + "]}");

            assertThat(response.statusCode()).isEqualTo(403);
            assertThat(onlyCrop(week(kitchenA, WEEK_31)).get("lines")).isEmpty();
        }

        /** AC6 and US-BE-02 AC2: the other kitchen's lines are shown but cannot be changed or cancelled. */
        @Test
        void kitchenCannotChangeOrCancelTheOtherKitchensLines() throws Exception {
            String lineOfB =
                    save(kitchenB, spinachItem, THURSDAY, lineJson(null, 1, crate, null)).get("lines").get(0).get("id").asString();

            HttpResponse<String> changed = put(kitchenA, spinachItem, THURSDAY, lineJson(lineOfB, 3, crate, null));
            JsonNode ownCellEmptied = save(kitchenA, spinachItem, THURSDAY);

            assertThat(changed.statusCode()).isEqualTo(403);
            assertThat(ownCellEmptied.get("lines")).hasSize(1);
            assertThat(ownCellEmptied.get("lines").get(0).get("containerCount").asInt()).isEqualTo(1);
        }

        @Test
        void gardenerAndAdminWithoutTheKitchenRoleCannotReadOrOrder() throws Exception {
            for (BrowserSession notKitchen : List.of(gardenerBrowser, adminBrowser)) {
                assertThat(notKitchen.get(WEEK_31).statusCode()).isEqualTo(403);
                assertThat(put(notKitchen, spinachItem, THURSDAY, lineJson(null, 1, crate, null)).statusCode())
                        .isEqualTo(403);
            }
        }

        /** AC7. */
        @Test
        void kitchenNotLinkedToACustomerIsRejected() throws Exception {
            BrowserSession unlinked = loggedIn(colleague("Kitchen C", Role.KITCHEN));

            assertThat(unlinked.get(WEEK_31).statusCode()).isEqualTo(403);
            assertThat(put(unlinked, spinachItem, THURSDAY, lineJson(null, 1, crate, null)).statusCode())
                    .isEqualTo(403);
        }

        /** AC15. */
        @Test
        void kitchenOfAnArchivedCustomerIsRejectedAndItsOrdersAreKept() throws Exception {
            save(kitchenA, spinachItem, THURSDAY, lineJson(null, 1, crate, null));
            assertThat(adminBrowser.post("/api/v1/customers/" + restaurantA + "/archive", "").statusCode())
                    .isEqualTo(200);

            assertThat(kitchenA.get(WEEK_31).statusCode()).isEqualTo(403);
            assertThat(put(kitchenA, spinachItem, THURSDAY).statusCode()).isEqualTo(403);
            assertThat(customersOf(onlyCrop(week(kitchenB, WEEK_31)).get("lines"))).containsExactly(restaurantA);
        }

        /** US-AU-04. */
        @Test
        void aPlanItemInAnotherOrganisationIsNotFound() throws Exception {
            OtherOrganisation other = otherOrganisation();

            assertThat(put(kitchenA, other.item(), THURSDAY, lineJson(null, 1, crate, null)).statusCode())
                    .isEqualTo(404);
        }

        /**
         * US-AU-04. A line is looked up in the kitchen's own cell and is not found. The two exceptions
         * answer as for any other customer (403) and any container that is not the crop's (400).
         */
        @Test
        void aLineCustomerOrContainerInAnotherOrganisationIsRejected() throws Exception {
            OtherOrganisation other = otherOrganisation();
            JsonNode theirRow = save(other.kitchen(), other.item(), THURSDAY, lineJson(null, 1, other.container(), null));
            JsonNode theirLine = theirRow.get("lines").get(0);
            String theirCustomer = theirLine.get("customerId").asString();
            String forTheirCustomer = "{\"customerId\":\"" + theirCustomer + "\",\"lines\":["
                    + lineJson(null, 1, crate, null) + "]}";

            assertThat(put(kitchenA, spinachItem, THURSDAY, lineJson(theirLine.get("id").asString(), 2, crate, null))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(kitchenA.put(cell(spinachItem, THURSDAY), forTheirCustomer).statusCode())
                    .isEqualTo(403);
            assertThat(put(kitchenA, spinachItem, THURSDAY, lineJson(null, 1, other.container(), null))
                            .statusCode())
                    .isEqualTo(400);
            assertThat(onlyCrop(week(kitchenA, WEEK_31)).get("lines")).isEmpty();
            assertThat(onlyCrop(week(other.kitchen(), WEEK_31)).get("lines")).hasSize(1);
        }

        /** US-AU-04: orders in another organisation are never in the week. */
        @Test
        void ordersFromAnotherOrganisationAreNeverReturned() throws Exception {
            OtherOrganisation other = otherOrganisation();
            save(other.kitchen(), other.item(), THURSDAY, lineJson(null, 1, other.container(), null));

            JsonNode week = week(kitchenA, WEEK_31);

            assertThat(week.get("crops")).hasSize(1);
            assertThat(onlyCrop(week).get("lines")).isEmpty();
            assertThat(onlyCrop(week(other.kitchen(), WEEK_31)).get("lines")).hasSize(1);
        }

        /** A line id from another cell cannot be changed through this one. */
        @Test
        void aLineFromAnotherCellIsNotFound() throws Exception {
            String saturdayLine =
                    save(kitchenA, spinachItem, SATURDAY, lineJson(null, 1, crate, null)).get("lines").get(0).get("id").asString();

            assertThat(put(kitchenA, spinachItem, THURSDAY, lineJson(saturdayLine, 2, crate, null)).statusCode())
                    .isEqualTo(404);
        }
    }

    /** AC9: what has been delivered so far, in kr. excluding VAT, from the week's weighings. */
    @Nested
    class DeliveredSoFar {

        @Test
        void isTheWeeksWeighingsForTheKitchensCustomer() throws Exception {
            price(spinach, 31, "40.00");
            weigh(restaurantA, 2_500, TUESDAY);
            weigh(restaurantA, 1_250, WEDNESDAY);
            weigh(restaurantB, 1_000, WEDNESDAY);

            assertThat(week(kitchenA, WEEK_31).get("deliveredSoFar").decimalValue()).isEqualByComparingTo("150.00");
            assertThat(week(kitchenB, WEEK_31).get("deliveredSoFar").decimalValue()).isEqualByComparingTo("40.00");
            assertThat(week(kitchenA, "/api/v1/orders/weeks/2030/32").get("deliveredSoFar").decimalValue())
                    .isEqualByComparingTo("0");
        }

        @Test
        void aWeighingWithoutAPriceCountsNothing() throws Exception {
            weigh(restaurantA, 2_500, WEDNESDAY);

            assertThat(week(kitchenA, WEEK_31).get("deliveredSoFar").decimalValue()).isEqualByComparingTo("0");
        }
    }

    /** US-BE-02: what a kitchen sees of the other kitchen's order. AC2 is {@link Access}. */
    @Nested
    class OtherKitchensOrder {

        private static final Set<String> LINE_FIELDS =
                Set.of("id", "customerId", "deliveryDate", "containerCount", "containerId", "note");

        /**
         * US-BE-02 AC1 and US-PR-02: the other kitchen's lines have its customer and never a price or
         * an amount, neither in the week nor in the answer to saving a cell.
         */
        @Test
        void otherKitchensLinesCarryNoPriceOrAmount() throws Exception {
            price(spinach, 31, "40.00");
            idOf(adminBrowser.post(
                    "/api/v1/customer-prices",
                    "{\"cropId\":\"" + spinach + "\",\"customerId\":\"" + restaurantB
                            + "\",\"fromYear\":2030,\"fromWeek\":31,\"pricePerKg\":137.35}"));
            save(kitchenB, spinachItem, THURSDAY, lineJson(null, 2, crate, "For the weekend"));
            weigh(restaurantB, 2_500, WEDNESDAY);

            HttpResponse<String> weekA = kitchenA.get(WEEK_31);
            HttpResponse<String> savedA = put(kitchenA, spinachItem, THURSDAY, lineJson(null, 1, crate, null));

            assertThat(weekA.statusCode()).as(weekA.body()).isEqualTo(200);
            assertThat(savedA.statusCode()).as(savedA.body()).isEqualTo(200);
            JsonNode rowInWeek = onlyCrop(json.readTree(weekA.body()));
            JsonNode savedRow = json.readTree(savedA.body());
            for (JsonNode row : List.of(rowInWeek, savedRow)) {
                JsonNode linesOfB = linesOf(row, restaurantB);
                assertThat(linesOfB).hasSize(1);
                assertThat(fieldsOf(linesOfB.get(0))).isEqualTo(LINE_FIELDS);
            }
            for (HttpResponse<String> response : List.of(weekA, savedA)) {
                assertThat(response.body())
                        .as("kitchen B's price and the amount of its weighing")
                        .doesNotContain("137.35")
                        .doesNotContain("343.3");
            }
            assertThat(json.readTree(weekA.body()).get("deliveredSoFar").decimalValue()).isEqualByComparingTo("0");
        }

        /** US-BE-02 AC3: a cancelled line is left out of the week, so the web app never counts it. */
        @Test
        void aCancelledLineIsNotInTheWeekSoItDoesNotCount() throws Exception {
            save(kitchenA, spinachItem, THURSDAY, lineJson(null, 2, crate, null));
            save(kitchenB, spinachItem, THURSDAY, lineJson(null, 1, crate, null));

            save(kitchenB, spinachItem, THURSDAY);

            JsonNode lines = onlyCrop(week(kitchenA, WEEK_31)).get("lines");
            assertThat(customersOf(lines)).containsExactly(restaurantA);
        }

        private Set<String> fieldsOf(JsonNode line) {
            return json.convertValue(line, new TypeReference<Map<String, Object>>() {}).keySet();
        }

        private JsonNode linesOf(JsonNode row, String customerId) {
            ArrayNode lines = json.createArrayNode();
            row.get("lines").forEach(line -> {
                if (line.get("customerId").asString().equals(customerId)) {
                    lines.add(line);
                }
            });
            return lines;
        }
    }

    /** A second organisation with its own kitchen, crop, container and plan for week 31. */
    private record OtherOrganisation(BrowserSession kitchen, String item, String container) {}

    private OtherOrganisation otherOrganisation() throws Exception {
        AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN);
        BrowserSession admin = loggedIn(otherAdmin);
        BrowserSession gardener =
                loggedIn(testUsers.createIn(otherAdmin.getOrganisationId(), "Other Gardener", Role.GARDENER));
        String customer = idOf(admin.post("/api/v1/customers", "{\"name\":\"Restaurant C\",\"invoiced\":true}"));
        AppUser kitchen = testUsers.createIn(otherAdmin.getOrganisationId(), "Kitchen C", Role.KITCHEN);
        assertThat(admin.put("/api/v1/users/" + kitchen.getId() + "/customer", "{\"customerId\":\"" + customer + "\"}")
                        .statusCode())
                .isEqualTo(200);
        String container = idOf(admin.post(
                "/api/v1/containers", "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":1800}"));
        String category = idOf(admin.post("/api/v1/categories", "{\"name\":\"Roots\"}"));
        String crop = crop(admin, category, "Carrot", container);
        String otherPlan = idOf(gardener.post("/api/v1/harvest-plans", "{\"isoYear\":2030,\"isoWeek\":31}"));
        String item = idOf(gardener.post(
                "/api/v1/harvest-plans/" + otherPlan + "/items",
                "{\"cropId\":\"" + crop + "\"," + itemJson("IN_SEASON", 2, container, null).substring(1)));
        return new OtherOrganisation(loggedIn(kitchen), item, container);
    }

    private JsonNode week(BrowserSession browser, String path) throws Exception {
        HttpResponse<String> response = browser.get(path);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private JsonNode onlyCrop(JsonNode week) {
        assertThat(week.get("crops")).hasSize(1);
        return week.get("crops").get(0);
    }

    private static List<String> customersOf(JsonNode lines) {
        List<String> customers = new ArrayList<>();
        lines.forEach(line -> customers.add(line.get("customerId").asString()));
        return customers;
    }

    private JsonNode save(BrowserSession browser, String itemId, String day, String... lines) throws Exception {
        HttpResponse<String> response = put(browser, itemId, day, lines);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private static HttpResponse<String> put(BrowserSession browser, String itemId, String day, String... lines)
            throws Exception {
        return browser.put(cell(itemId, day), "{\"lines\":[" + String.join(",", lines) + "]}");
    }

    private static String cell(String itemId, String day) {
        return "/api/v1/orders/items/" + itemId + "/days/" + day;
    }

    private static String lineJson(String id, int count, String containerId, String note) {
        return "{" + (id == null ? "" : "\"id\":\"" + id + "\",") + "\"containerCount\":" + count
                + ",\"containerId\":\"" + containerId + "\"" + (note == null ? "" : ",\"note\":\"" + note + "\"")
                + "}";
    }

    private String detail(HttpResponse<String> response) throws Exception {
        return json.readTree(response.body()).get("detail").asString();
    }

    private String planItem(String cropId, String status, int count, String containerId, String note)
            throws Exception {
        return idOf(gardenerBrowser.post(
                "/api/v1/harvest-plans/" + plan + "/items",
                "{\"cropId\":\"" + cropId + "\"," + itemJson(status, count, containerId, note).substring(1)));
    }

    private String item(String itemId) {
        return "/api/v1/harvest-plans/" + plan + "/items/" + itemId;
    }

    private static String itemJson(String status, int count, String containerId, String note) {
        return "{\"status\":\"" + status + "\",\"containerCount\":" + count + ",\"containerId\":\"" + containerId
                + "\"" + (note == null ? "" : ",\"note\":\"" + note + "\"") + "}";
    }

    /** A price per kg for the crop from Monday of the week in 2030. */
    private void price(String cropId, int week, String pricePerKg) throws Exception {
        idOf(adminBrowser.post(
                "/api/v1/crop-prices",
                "{\"cropId\":\"" + cropId + "\",\"fromYear\":2030,\"fromWeek\":" + week + ",\"pricePerKg\":"
                        + pricePerKg + "}"));
    }

    private void weigh(String customerId, int netGrams, String day) throws Exception {
        idOf(gardenerBrowser.post(
                "/api/v1/weighings",
                "{\"idempotencyKey\":\"" + UUID.randomUUID() + "\",\"cropId\":\"" + spinach + "\",\"customerId\":\"" + customerId + "\",\"grossGrams\":" + netGrams
                        + ",\"weighedOn\":\"" + day + "\"}"));
    }

    private String container(String name, String icon, String countsAsHalfOf) throws Exception {
        String countsAs = countsAsHalfOf == null
                ? ""
                : ",\"countsAs\":{\"containerId\":\"" + countsAsHalfOf + "\",\"numerator\":1,\"denominator\":2}";
        return idOf(adminBrowser.post(
                "/api/v1/containers",
                "{\"name\":\"" + name + "\",\"icon\":\"" + icon + "\",\"tareGrams\":900" + countsAs + "}"));
    }

    private String crop(BrowserSession browser, String categoryId, String name, String... containerIds)
            throws Exception {
        return idOf(browser.post(
                "/api/v1/crops",
                "{\"name\":\"" + name + "\",\"categoryId\":\"" + categoryId + "\",\"containerIds\":[\""
                        + String.join("\",\"", containerIds) + "\"]}"));
    }

    private AppUser kitchenOf(String customerId, String name) throws Exception {
        AppUser kitchen = colleague(name, Role.KITCHEN);
        HttpResponse<String> linked = adminBrowser.put(
                "/api/v1/users/" + kitchen.getId() + "/customer", "{\"customerId\":\"" + customerId + "\"}");
        assertThat(linked.statusCode()).as(linked.body()).isEqualTo(200);
        return kitchen;
    }

    private AppUser colleague(String name, Role... roles) {
        return testUsers.createIn(admin.getOrganisationId(), name, roles);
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
