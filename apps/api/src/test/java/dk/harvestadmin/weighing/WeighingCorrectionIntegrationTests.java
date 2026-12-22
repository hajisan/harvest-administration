package dk.harvestadmin.weighing;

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
import dk.harvestadmin.prices.CropPriceService;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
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
 * US-VE-02 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app: correcting, deleting and restoring a weighing, and its
 * history. Roles and organisation scope follow US-AU-04.
 *
 * <p>Today is Monday 29 July 2030 (week 31) in Danish time.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@FixedTime(WeighingCorrectionIntegrationTests.TODAY + "T08:00:00Z")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class WeighingCorrectionIntegrationTests {

    private static final String WEIGHINGS = "/api/v1/weighings";
    static final String TODAY = "2030-07-29";
    private static final String YESTERDAY = "2030-07-28";
    private static final String DAY_BEFORE_YESTERDAY = "2030-07-27";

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
    private WeighingService service;

    @Autowired
    private CropPriceService cropPrices;

    private AppUser admin;
    private AppUser gardener;
    private BrowserSession adminBrowser;
    private BrowserSession gardenerBrowser;
    private String spinach;
    private String kale;
    private String restaurantA;
    private String restaurantB;
    private String deliTub;
    private String crate;

    @BeforeEach
    void logInWithTwoCropsTwoCustomersAndTwoContainers() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
        gardener = testUsers.createIn(admin.getOrganisationId(), "Test Gardener", Role.GARDENER);
        gardenerBrowser = loggedIn(gardener);
        String leaves = idOf(adminBrowser.post("/api/v1/categories", "{\"name\":\"Leaves\"}"));
        spinach = idOf(adminBrowser.post(
                "/api/v1/crops", "{\"name\":\"Spinach\",\"categoryId\":\"" + leaves + "\"}"));
        kale = idOf(adminBrowser.post("/api/v1/crops", "{\"name\":\"Kale\",\"categoryId\":\"" + leaves + "\"}"));
        restaurantA = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant A\",\"invoiced\":true}"));
        restaurantB = idOf(adminBrowser.post("/api/v1/customers", "{\"name\":\"Restaurant B\",\"invoiced\":true}"));
        deliTub = idOf(adminBrowser.post("/api/v1/containers", containerJson("Deli tub", 130)));
        crate = idOf(adminBrowser.post("/api/v1/containers", containerJson("Crate", 900)));
    }

    /** AC1: the new values are saved, and the old ones are kept with who and when. */
    @Nested
    class Correction {

        @Test
        void ac1_correctionSavesNewValuesAndKeepsOldWithWhoAndWhen() throws Exception {
            price(spinach, 31, "40.00");
            price(kale, 31, "60.00");
            String id = register(spinach, restaurantA, deliTub, 3, 1_390, TODAY);

            JsonNode corrected = correct(gardenerBrowser, id, correctionJson(kale, restaurantB, crate, 1, 2_400));

            assertThat(corrected.get("cropId").asString()).isEqualTo(kale);
            assertThat(corrected.get("customerId").asString()).isEqualTo(restaurantB);
            assertThat(corrected.get("containerId").asString()).isEqualTo(crate);
            assertThat(corrected.get("netGrams").asInt()).isEqualTo(1_500);
            assertThat(corrected.get("cropAndCustomerFixed").asBoolean()).isFalse();
            assertThat(onlyWeighingOn(TODAY).get("netGrams").asInt()).isEqualTo(1_500);
            JsonNode update = history(gardenerBrowser, id).get(1);
            assertThat(update.get("kind").asString()).isEqualTo("UPDATE");
            assertThat(update.get("byName").asString()).isEqualTo("Test Gardener");
            assertThat(update.get("at").asString()).isEqualTo("2030-07-29T08:00:00Z");
            assertThat(update.get("before").get("cropId").asString()).isEqualTo(spinach);
            assertThat(update.get("before").get("customerId").asString()).isEqualTo(restaurantA);
            assertThat(update.get("before").get("containerId").asString()).isEqualTo(deliTub);
            assertThat(update.get("before").get("netGrams").asInt()).isEqualTo(1_000);
            assertThat(update.get("after").get("netGrams").asInt()).isEqualTo(1_500);
            assertThat(revisionsInDatabase(id)).containsExactly(Map.entry("UPDATE", gardener.getId()));
        }

        /** BR-04: a new weight keeps the price, a new crop or customer gets the one valid on the day. */
        @Test
        void newWeightKeepsThePriceAndNewCropGetsTheCropsPriceOnTheDay() throws Exception {
            String spinachPrice = price(spinach, 31, "40.00");
            price(kale, 31, "60.00");
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);
            assertThat(adminBrowser
                            .put("/api/v1/crop-prices/" + spinachPrice, "{\"pricePerKg\":45.00}")
                            .statusCode())
                    .isEqualTo(200);

            JsonNode lighter = correct(gardenerBrowser, id, correctionJson(spinach, restaurantA, null, null, 500));
            assertThat(lighter.get("pricePerKg").decimalValue()).isEqualByComparingTo("40.00");
            assertThat(lighter.get("amount").decimalValue()).isEqualByComparingTo("20.00");

            JsonNode otherCrop = correct(gardenerBrowser, id, correctionJson(kale, restaurantA, null, null, 500));
            assertThat(otherCrop.get("pricePerKg").decimalValue()).isEqualByComparingTo("60.00");
            assertThat(otherCrop.get("amount").decimalValue()).isEqualByComparingTo("30.00");
        }

        /** US-VE-01 AC10: keeping the container keeps the tare the weighing was weighed with. */
        @Test
        void keepingTheContainerKeepsItsTareAndANewContainerGetsItsTareNow() throws Exception {
            String id = register(spinach, restaurantA, deliTub, 3, 1_390, TODAY);
            adminBrowser.put("/api/v1/containers/" + deliTub, containerJson("Deli tub", 150));

            JsonNode moreTubs = correct(gardenerBrowser, id, correctionJson(spinach, restaurantA, deliTub, 4, 1_520));
            assertThat(moreTubs.get("tareGramsEach").asInt()).isEqualTo(130);
            assertThat(moreTubs.get("netGrams").asInt()).isEqualTo(1_000);

            JsonNode inACrate = correct(gardenerBrowser, id, correctionJson(spinach, restaurantA, crate, 1, 1_900));
            assertThat(inACrate.get("tareGramsEach").asInt()).isEqualTo(900);
            assertThat(inACrate.get("netGrams").asInt()).isEqualTo(1_000);
        }

        @Test
        void correctionLeavingNoNetWeightIsRejectedAndChangesNothing() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            HttpResponse<String> response =
                    gardenerBrowser.put(weighing(id), correctionJson(spinach, restaurantA, crate, 1, 900));

            assertThat(response.statusCode()).isEqualTo(400);
            assertThat(onlyWeighingOn(TODAY).get("netGrams").asInt()).isEqualTo(1_000);
            assertThat(history(gardenerBrowser, id)).hasSize(1);
        }

        @Test
        void anArchivedCropIsAConflict() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);
            assertThat(adminBrowser.post("/api/v1/crops/" + kale + "/archive", "").statusCode())
                    .isEqualTo(200);

            assertThat(gardenerBrowser
                            .put(weighing(id), correctionJson(kale, restaurantA, null, null, 1_000))
                            .statusCode())
                    .isEqualTo(409);
        }

        @Test
        void aCorrectionWithTheSameValuesWritesNoHistory() throws Exception {
            String id = register(spinach, restaurantA, deliTub, 3, 1_390, TODAY);

            correct(gardenerBrowser, id, correctionJson(spinach, restaurantA, deliTub, 3, 1_390));

            assertThat(history(gardenerBrowser, id)).hasSize(1);
        }
    }

    /** AC2 and AC4: a deleted weighing does not count, and undoing it makes it count again. */
    @Nested
    class Deletion {

        @Test
        void ac2_deletedWeighingDoesNotCountInTotalsButIsKeptWithWhoAndWhen() throws Exception {
            price(spinach, 31, "40.00");
            register(spinach, restaurantA, null, null, 2_000, TODAY);
            String deleted = register(spinach, restaurantA, null, null, 1_000, TODAY);

            assertThat(gardenerBrowser.delete(weighing(deleted)).statusCode()).isEqualTo(204);

            assertThat(weighingsOn(TODAY)).hasSize(1);
            JsonNode total = totalsToday().get("total");
            assertThat(total.get("netGrams").asLong()).isEqualTo(2_000);
            assertThat(total.get("amount").decimalValue()).isEqualByComparingTo("80.00");
            assertThat(total.get("weighings").asInt()).isEqualTo(1);
            assertThat(cropTotalsToday().get("crops").get(0).get("total").get("netGrams").asLong())
                    .isEqualTo(2_000);
            Map<String, Object> row = jdbc.sql("SELECT deleted_at, deleted_by FROM weighing WHERE id = ?")
                    .param(UUID.fromString(deleted))
                    .query()
                    .singleRow();
            assertThat(row.get("deleted_by")).isEqualTo(gardener.getId());
            assertThat(row.get("deleted_at")).isNotNull();
        }

        @Test
        void ac4_undoRestoresWeighingSoItCountsAgain() throws Exception {
            price(spinach, 31, "40.00");
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);
            assertThat(gardenerBrowser.delete(weighing(id)).statusCode()).isEqualTo(204);
            assertThat(totalsToday().get("total").get("netGrams").asLong()).isZero();

            HttpResponse<String> restored = gardenerBrowser.post(weighing(id) + "/restore", "");

            assertThat(restored.statusCode()).as(restored.body()).isEqualTo(200);
            assertThat(onlyWeighingOn(TODAY).get("id").asString()).isEqualTo(id);
            assertThat(totalsToday().get("total").get("netGrams").asLong()).isEqualTo(1_000);
            assertThat(totalsToday().get("total").get("amount").decimalValue()).isEqualByComparingTo("40.00");
            assertThat(cropTotalsToday().get("crops")).hasSize(1);
        }

        @Test
        void deletingTwiceOrRestoringAWeighingThatIsNotDeletedIsAConflict() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            assertThat(gardenerBrowser.post(weighing(id) + "/restore", "").statusCode()).isEqualTo(409);
            assertThat(gardenerBrowser.delete(weighing(id)).statusCode()).isEqualTo(204);
            assertThat(gardenerBrowser.delete(weighing(id)).statusCode()).isEqualTo(409);
            assertThat(gardenerBrowser
                            .put(weighing(id), correctionJson(spinach, restaurantA, null, null, 500))
                            .statusCode())
                    .isEqualTo(409);
        }

        @Test
        void deletedWeighingMissingAPriceLeavesTheListOfMissingPrices() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            assertThat(gardenerBrowser.delete(weighing(id)).statusCode()).isEqualTo(204);

            HttpResponse<String> missing = adminBrowser.get(WEIGHINGS + "/missing-price");
            assertThat(json.readTree(missing.body())).isEmpty();
        }
    }

    /** AC3: every change in order, with who and when. */
    @Nested
    class History {

        @Test
        void ac3_historyListsEveryChangeInOrder() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);
            correct(gardenerBrowser, id, correctionJson(spinach, restaurantA, null, null, 900));
            assertThat(gardenerBrowser.delete(weighing(id)).statusCode()).isEqualTo(204);
            assertThat(adminBrowser.post(weighing(id) + "/restore", "").statusCode()).isEqualTo(200);

            JsonNode history = history(gardenerBrowser, id);

            assertThat(kinds(history)).containsExactly("REGISTER", "UPDATE", "DELETE", "RESTORE");
            assertThat(history.get(0).get("byName").asString()).isEqualTo("Test Gardener");
            assertThat(history.get(0).get("after").get("netGrams").asInt()).isEqualTo(1_000);
            assertThat(history.get(0).has("before")).isFalse();
            assertThat(history.get(1).get("before").get("netGrams").asInt()).isEqualTo(1_000);
            assertThat(history.get(1).get("after").get("netGrams").asInt()).isEqualTo(900);
            assertThat(history.get(2).get("byName").asString()).isEqualTo("Test Gardener");
            assertThat(history.get(2).has("after")).isFalse();
            assertThat(history.get(3).get("byName").asString()).isEqualTo("Test Admin");
        }

        /** The name lookup gives names only, never e-mail addresses. */
        @Test
        void historyNamesWhoButNeverTheirEmail() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            HttpResponse<String> response = adminBrowser.get(weighing(id) + "/history");

            assertThat(response.statusCode()).isEqualTo(200);
            assertThat(response.body()).contains("Test Gardener").doesNotContain(gardener.getEmail());
        }

        @Test
        void aDeletedWeighingStillHasItsHistory() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);
            assertThat(gardenerBrowser.delete(weighing(id)).statusCode()).isEqualTo(204);

            assertThat(kinds(history(adminBrowser, id))).containsExactly("REGISTER", "DELETE");
        }
    }

    /** Decided on the story: a new price or a free mark is a change to the amount, so it is in the history. */
    @Nested
    class PriceChanges {

        @Test
        void aNewDefaultPriceWritesAnUpdateWithTheAdministrator() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            price(spinach, 31, "40.00");

            JsonNode update = history(gardenerBrowser, id).get(1);
            assertThat(update.get("kind").asString()).isEqualTo("UPDATE");
            assertThat(update.get("byName").asString()).isEqualTo("Test Admin");
            assertThat(update.get("before").get("priceStatus").asString()).isEqualTo("MISSING");
            assertThat(update.get("before").has("pricePerKg")).isFalse();
            assertThat(update.get("after").get("priceStatus").asString()).isEqualTo("PRICED");
            assertThat(update.get("after").get("pricePerKg").decimalValue()).isEqualByComparingTo("40.00");
            assertThat(update.get("after").get("amount").decimalValue()).isEqualByComparingTo("40.00");
        }

        @Test
        void aNewCustomerPriceWritesAnUpdateWithTheAdministrator() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            idOf(adminBrowser.post("/api/v1/customer-prices", customerPriceJson(spinach, restaurantA, "55.00")));

            JsonNode update = history(gardenerBrowser, id).get(1);
            assertThat(update.get("byName").asString()).isEqualTo("Test Admin");
            assertThat(update.get("after").get("pricePerKg").decimalValue()).isEqualByComparingTo("55.00");
        }

        @Test
        void markingFreeAndUndoingItWritesAnUpdateEach() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            assertThat(adminBrowser.put(weighing(id) + "/free", "{\"free\":true}").statusCode()).isEqualTo(200);
            assertThat(adminBrowser.put(weighing(id) + "/free", "{\"free\":false}").statusCode()).isEqualTo(200);

            JsonNode history = history(gardenerBrowser, id);
            assertThat(kinds(history)).containsExactly("REGISTER", "UPDATE", "UPDATE");
            assertThat(history.get(1).get("after").get("priceStatus").asString()).isEqualTo("FREE");
            assertThat(history.get(2).get("after").get("priceStatus").asString()).isEqualTo("MISSING");
        }

        @Test
        void usingTheValidPriceWritesAnUpdate() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);
            price(spinach, 31, "40.00");
            takePriceFrom(id);

            assertThat(adminBrowser.post(weighing(id) + "/valid-price", "").statusCode()).isEqualTo(200);

            JsonNode history = history(gardenerBrowser, id);
            assertThat(kinds(history)).containsExactly("REGISTER", "UPDATE");
            assertThat(history.get(1).get("after").get("pricePerKg").decimalValue()).isEqualByComparingTo("40.00");
        }
    }

    /**
     * #166: two changes to the same weighing at the same time are made one after the other. The first
     * is still open when the second starts, so the second must wait and then see the first.
     */
    @Nested
    class AtTheSameTime {

        @Test
        void ac1_twoCorrectionsAreAppliedInOrderAndTheLastWins() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            int second = statusWhileOpen(
                    () -> service.correct(signedIn(gardener), UUID.fromString(id), weight(900)),
                    () -> adminBrowser.put(weighing(id), correctionJson(spinach, restaurantA, null, null, 800)));

            assertThat(second).isEqualTo(200);
            assertThat(onlyWeighingOn(TODAY).get("netGrams").asInt()).isEqualTo(800);
            JsonNode history = history(gardenerBrowser, id);
            assertThat(kinds(history)).containsExactly("REGISTER", "UPDATE", "UPDATE");
            assertThat(history.get(1).get("byName").asString()).isEqualTo("Test Gardener");
            assertThat(history.get(1).get("before").get("netGrams").asInt()).isEqualTo(1_000);
            assertThat(history.get(1).get("after").get("netGrams").asInt()).isEqualTo(900);
            assertThat(history.get(2).get("byName").asString()).isEqualTo("Test Admin");
            assertThat(history.get(2).get("before").get("netGrams").asInt()).isEqualTo(900);
            assertThat(history.get(2).get("after").get("netGrams").asInt()).isEqualTo(800);
        }

        @Test
        void ac2_theSameCorrectionTwiceIsInTheHistoryOnce() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            int second = statusWhileOpen(
                    () -> service.correct(signedIn(gardener), UUID.fromString(id), weight(900)),
                    () -> gardenerBrowser.put(weighing(id), correctionJson(spinach, restaurantA, null, null, 900)));

            assertThat(second).isEqualTo(200);
            assertThat(onlyWeighingOn(TODAY).get("netGrams").asInt()).isEqualTo(900);
            assertThat(kinds(history(gardenerBrowser, id))).containsExactly("REGISTER", "UPDATE");
        }

        @Test
        void aDeletionDuringACorrectionIsNotUndoneByIt() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            int second = statusWhileOpen(
                    () -> service.correct(signedIn(gardener), UUID.fromString(id), weight(900)),
                    () -> gardenerBrowser.delete(weighing(id)));

            assertThat(second).isEqualTo(204);
            assertThat(weighingsOn(TODAY)).isEmpty();
            assertThat(kinds(history(gardenerBrowser, id))).containsExactly("REGISTER", "UPDATE", "DELETE");
        }

        @Test
        void aCorrectionDuringADeletionIsAConflict() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            int second = statusWhileOpen(
                    () -> service.delete(signedIn(gardener), UUID.fromString(id)),
                    () -> gardenerBrowser.put(weighing(id), correctionJson(spinach, restaurantA, null, null, 900)));

            assertThat(second).isEqualTo(409);
            assertThat(kinds(history(gardenerBrowser, id))).containsExactly("REGISTER", "DELETE");
        }

        @Test
        void aSecondDeletionIsAConflictAndInTheHistoryOnce() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            int second = statusWhileOpen(
                    () -> service.delete(signedIn(gardener), UUID.fromString(id)),
                    () -> gardenerBrowser.delete(weighing(id)));

            assertThat(second).isEqualTo(409);
            assertThat(kinds(history(gardenerBrowser, id))).containsExactly("REGISTER", "DELETE");
        }

        @Test
        void aSecondRestoreIsAConflictAndInTheHistoryOnce() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);
            assertThat(gardenerBrowser.delete(weighing(id)).statusCode()).isEqualTo(204);

            int second = statusWhileOpen(
                    () -> service.restore(signedIn(gardener), UUID.fromString(id)),
                    () -> gardenerBrowser.post(weighing(id) + "/restore", ""));

            assertThat(second).isEqualTo(409);
            assertThat(kinds(history(gardenerBrowser, id))).containsExactly("REGISTER", "DELETE", "RESTORE");
        }

        @Test
        void markingFreeDuringACorrectionKeepsBoth() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            int second = statusWhileOpen(
                    () -> service.correct(signedIn(gardener), UUID.fromString(id), weight(900)),
                    () -> adminBrowser.put(weighing(id) + "/free", "{\"free\":true}"));

            assertThat(second).isEqualTo(200);
            JsonNode saved = onlyWeighingOn(TODAY);
            assertThat(saved.get("netGrams").asInt()).isEqualTo(900);
            assertThat(saved.get("priceStatus").asString()).isEqualTo("FREE");
        }

        @Test
        void usingTheValidPriceDuringACorrectionKeepsBoth() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);
            price(spinach, 31, "40.00");
            takePriceFrom(id);

            int second = statusWhileOpen(
                    () -> service.correct(signedIn(gardener), UUID.fromString(id), weight(900)),
                    () -> adminBrowser.post(weighing(id) + "/valid-price", ""));

            assertThat(second).isEqualTo(200);
            JsonNode saved = onlyWeighingOn(TODAY);
            assertThat(saved.get("netGrams").asInt()).isEqualTo(900);
            assertThat(saved.get("pricePerKg").decimalValue()).isEqualByComparingTo("40.00");
        }

        @Test
        void aNewPriceDuringACorrectionOfTheWeightKeepsBoth() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            int second = statusWhileOpen(
                    () -> service.correct(signedIn(gardener), UUID.fromString(id), weight(900)),
                    () -> adminBrowser.post("/api/v1/crop-prices", cropPriceJson(spinach, "40.00")));

            assertThat(second).isEqualTo(201);
            JsonNode saved = onlyWeighingOn(TODAY);
            assertThat(saved.get("netGrams").asInt()).isEqualTo(900);
            assertThat(saved.get("pricePerKg").decimalValue()).isEqualByComparingTo("40.00");
            JsonNode newPrice = history(gardenerBrowser, id).get(2);
            assertThat(newPrice.get("before").get("netGrams").asInt()).isEqualTo(900);
        }

        /** The price waits for the correction and then sees that the weighing is of another crop. */
        @Test
        void aNewPriceForTheOldCropDoesNotReachAWeighingCorrectedToAnotherCrop() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            int second = statusWhileOpen(
                    () -> service.correct(signedIn(gardener), UUID.fromString(id), values(kale, restaurantA, 1_000)),
                    () -> adminBrowser.post("/api/v1/crop-prices", cropPriceJson(spinach, "40.00")));

            assertThat(second).isEqualTo(201);
            assertMissingPriceAndCorrectedOnce(id, kale, restaurantA);
        }

        /** As for the crop, with a price of the old customer's own. */
        @Test
        void aNewPriceForTheOldCustomerDoesNotReachAWeighingCorrectedToAnotherCustomer() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            int second = statusWhileOpen(
                    () -> service.correct(signedIn(gardener), UUID.fromString(id), values(spinach, restaurantB, 1_000)),
                    () -> adminBrowser.post("/api/v1/customer-prices", customerPriceJson(spinach, restaurantA, "55.00")));

            assertThat(second).isEqualTo(201);
            assertMissingPriceAndCorrectedOnce(id, spinach, restaurantB);
        }

        /** The other way round: the correction waits for the price, and then drops it with the old crop. */
        @Test
        void aCorrectionToAnotherCropDuringANewPriceIsNotOverwrittenByIt() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            int second = statusWhileOpen(
                    () -> cropPrices.create(signedIn(admin), UUID.fromString(spinach), 2030, 31, new BigDecimal("40.00")),
                    () -> gardenerBrowser.put(weighing(id), correctionJson(kale, restaurantA, null, null, 1_000)));

            assertThat(second).isEqualTo(200);
            JsonNode saved = onlyWeighingOn(TODAY);
            assertThat(saved.get("cropId").asString()).isEqualTo(kale);
            assertThat(saved.get("priceStatus").asString()).isEqualTo("MISSING");
            JsonNode correction = history(gardenerBrowser, id).get(2);
            assertThat(correction.get("before").get("pricePerKg").decimalValue()).isEqualByComparingTo("40.00");
        }

        private void assertMissingPriceAndCorrectedOnce(String id, String cropId, String customerId) throws Exception {
            JsonNode saved = onlyWeighingOn(TODAY);
            assertThat(saved.get("cropId").asString()).isEqualTo(cropId);
            assertThat(saved.get("customerId").asString()).isEqualTo(customerId);
            assertThat(saved.get("priceStatus").asString()).isEqualTo("MISSING");
            assertThat(saved.has("pricePerKg")).isFalse();
            JsonNode history = history(gardenerBrowser, id);
            assertThat(kinds(history)).as("the price is not in the history").containsExactly("REGISTER", "UPDATE");
            assertThat(history.get(1).get("byName").asString()).isEqualTo("Test Gardener");
        }

        private int statusWhileOpen(Runnable first, Callable<HttpResponse<String>> second) throws Exception {
            return new OverlappingChanges(transaction, jdbc).whileOpen(first, second).statusCode();
        }

        private WeighingCorrection weight(int grossGrams) {
            return values(spinach, restaurantA, grossGrams);
        }

        private static WeighingCorrection values(String cropId, String customerId, int grossGrams) {
            return new WeighingCorrection(UUID.fromString(cropId), UUID.fromString(customerId), null, null, grossGrams);
        }
    }

    /** AC5 and the days a gardener may change, as for the rest of Vejning. */
    @Nested
    class Access {

        @Test
        void ac5_kitchenCannotChangeDeleteRestoreOrReadTheHistory() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);
            BrowserSession kitchen = loggedIn(colleague(Role.KITCHEN));

            assertThat(kitchen.put(weighing(id), correctionJson(spinach, restaurantA, null, null, 500))
                            .statusCode())
                    .isEqualTo(403);
            assertThat(kitchen.delete(weighing(id)).statusCode()).isEqualTo(403);
            assertThat(kitchen.post(weighing(id) + "/restore", "").statusCode()).isEqualTo(403);
            assertThat(kitchen.get(weighing(id) + "/history").statusCode()).isEqualTo(403);
            assertThat(onlyWeighingOn(TODAY).get("netGrams").asInt()).isEqualTo(1_000);
        }

        @Test
        void ac5_weighingInAnotherOrganisationIsNotFound() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);
            AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN, Role.GARDENER);
            BrowserSession other = loggedIn(otherAdmin);

            assertThat(other.put(weighing(id), correctionJson(spinach, restaurantA, null, null, 500))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(other.delete(weighing(id)).statusCode()).isEqualTo(404);
            assertThat(other.post(weighing(id) + "/restore", "").statusCode()).isEqualTo(404);
            assertThat(other.get(weighing(id) + "/history").statusCode()).isEqualTo(404);
            assertThat(onlyWeighingOn(TODAY).get("netGrams").asInt()).isEqualTo(1_000);
            assertThat(history(gardenerBrowser, id)).hasSize(1);
        }

        @Test
        void aCropCustomerOrContainerInAnotherOrganisationIsNotFound() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);
            AppUser otherAdmin = testUsers.create("Other Admin", Role.ADMIN);
            BrowserSession other = loggedIn(otherAdmin);
            String roots = idOf(other.post("/api/v1/categories", "{\"name\":\"Roots\"}"));
            String carrot =
                    idOf(other.post("/api/v1/crops", "{\"name\":\"Carrot\",\"categoryId\":\"" + roots + "\"}"));
            String otherCustomer =
                    idOf(other.post("/api/v1/customers", "{\"name\":\"Restaurant C\",\"invoiced\":true}"));
            String otherCrate = idOf(other.post(
                    "/api/v1/containers", "{\"name\":\"Crate\",\"icon\":\"CRATE\",\"tareGrams\":100}"));

            assertThat(gardenerBrowser
                            .put(weighing(id), correctionJson(carrot, restaurantA, null, null, 1_000))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(gardenerBrowser
                            .put(weighing(id), correctionJson(spinach, otherCustomer, null, null, 1_000))
                            .statusCode())
                    .isEqualTo(404);
            assertThat(gardenerBrowser
                            .put(weighing(id), correctionJson(spinach, restaurantA, otherCrate, 1, 1_000))
                            .statusCode())
                    .isEqualTo(404);
        }

        @Test
        void gardenerChangesWeighingsFromYesterday() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, YESTERDAY);

            correct(gardenerBrowser, id, correctionJson(spinach, restaurantA, null, null, 800));
            assertThat(gardenerBrowser.delete(weighing(id)).statusCode()).isEqualTo(204);
            assertThat(gardenerBrowser.post(weighing(id) + "/restore", "").statusCode()).isEqualTo(200);
        }

        @Test
        void gardenerCannotChangeAnEarlierWeighingButAdminCan() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, YESTERDAY);
            moveTo(id, DAY_BEFORE_YESTERDAY);

            assertThat(gardenerBrowser
                            .put(weighing(id), correctionJson(spinach, restaurantA, null, null, 500))
                            .statusCode())
                    .isEqualTo(403);
            assertThat(gardenerBrowser.delete(weighing(id)).statusCode()).isEqualTo(403);
            assertThat(history(gardenerBrowser, id)).hasSize(1);

            correct(adminBrowser, id, correctionJson(spinach, restaurantA, null, null, 500));
            assertThat(adminBrowser.delete(weighing(id)).statusCode()).isEqualTo(204);
            assertThat(gardenerBrowser.post(weighing(id) + "/restore", "").statusCode()).isEqualTo(403);
            assertThat(adminBrowser.post(weighing(id) + "/restore", "").statusCode()).isEqualTo(200);
        }

        @Test
        void notLoggedInIsRejected() throws Exception {
            String id = register(spinach, restaurantA, null, null, 1_000, TODAY);

            assertThat(new BrowserSession(port).get(weighing(id) + "/history").statusCode())
                    .isEqualTo(401);
        }
    }

    private String register(
            String cropId, String customerId, String containerId, Integer count, int grossGrams, String day)
            throws Exception {
        HttpResponse<String> response = gardenerBrowser.post(
                WEIGHINGS, weighingJson(cropId, customerId, containerId, count, grossGrams, day));
        assertThat(response.statusCode()).as(response.body()).isEqualTo(201);
        return json.readTree(response.body()).get("id").asString();
    }

    private JsonNode correct(BrowserSession browser, String id, String body) throws Exception {
        HttpResponse<String> response = browser.put(weighing(id), body);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private JsonNode history(BrowserSession browser, String id) throws Exception {
        HttpResponse<String> response = browser.get(weighing(id) + "/history");
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private static List<String> kinds(JsonNode history) {
        List<String> kinds = new ArrayList<>();
        history.forEach(change -> kinds.add(change.get("kind").asString()));
        return kinds;
    }

    private List<Map.Entry<String, UUID>> revisionsInDatabase(String weighingId) {
        return jdbc.sql("SELECT change_type, changed_by FROM weighing_revision WHERE weighing_id = ? ORDER BY changed_at")
                .param(UUID.fromString(weighingId))
                .query((row, n) -> Map.entry(row.getString("change_type"), row.getObject("changed_by", UUID.class)))
                .list();
    }

    private JsonNode weighingsOn(String day) throws Exception {
        HttpResponse<String> response = gardenerBrowser.get(WEIGHINGS + "?day=" + day);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private JsonNode onlyWeighingOn(String day) throws Exception {
        JsonNode weighings = weighingsOn(day);
        assertThat(weighings).hasSize(1);
        return weighings.get(0);
    }

    private JsonNode totalsToday() throws Exception {
        HttpResponse<String> response = adminBrowser.get("/api/v1/overview/totals?from=" + TODAY + "&to=" + TODAY);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private JsonNode cropTotalsToday() throws Exception {
        HttpResponse<String> response = adminBrowser.get("/api/v1/overview/crops?from=" + TODAY + "&to=" + TODAY);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private void moveTo(String weighingId, String day) {
        jdbc.sql("UPDATE weighing SET weighed_on = ?::date WHERE id = ?")
                .params(day, UUID.fromString(weighingId))
                .update();
    }

    /** The price was there before the weighing, as for an imported row without a price: undo what it gave. */
    private void takePriceFrom(String weighingId) {
        jdbc.sql("DELETE FROM weighing_revision WHERE weighing_id = ?")
                .param(UUID.fromString(weighingId))
                .update();
        jdbc.sql("UPDATE weighing SET price_per_kg = NULL, price_status = 'MISSING' WHERE id = ?")
                .param(UUID.fromString(weighingId))
                .update();
    }

    /** A price per kg for the crop from Monday of week 31 in 2030, today's week. */
    private static String cropPriceJson(String cropId, String pricePerKg) {
        return "{\"cropId\":\"" + cropId + "\",\"fromYear\":2030,\"fromWeek\":31,\"pricePerKg\":" + pricePerKg + "}";
    }

    /** The customer's own price per kg for the crop from Monday of week 31 in 2030. */
    private static String customerPriceJson(String cropId, String customerId, String pricePerKg) {
        return "{\"cropId\":\"" + cropId + "\",\"customerId\":\"" + customerId
                + "\",\"fromYear\":2030,\"fromWeek\":31,\"pricePerKg\":" + pricePerKg + "}";
    }

    /** A price per kg for the crop from Monday of the week in 2030. */
    private String price(String cropId, int week, String pricePerKg) throws Exception {
        return idOf(adminBrowser.post(
                "/api/v1/crop-prices",
                "{\"cropId\":\"" + cropId + "\",\"fromYear\":2030,\"fromWeek\":" + week + ",\"pricePerKg\":"
                        + pricePerKg + "}"));
    }

    private static String weighing(String id) {
        return WEIGHINGS + "/" + id;
    }

    private static String weighingJson(
            String cropId, String customerId, String containerId, Integer count, int grossGrams, String day) {
        return "{\"idempotencyKey\":\"" + UUID.randomUUID() + "\",\"cropId\":\"" + cropId + "\",\"customerId\":\"" + customerId + "\""
                + (containerId == null ? "" : ",\"containerId\":\"" + containerId + "\"")
                + (count == null ? "" : ",\"containerCount\":" + count)
                + ",\"grossGrams\":" + grossGrams
                + ",\"weighedOn\":\"" + day + "\"}";
    }

    private static String correctionJson(
            String cropId, String customerId, String containerId, Integer count, int grossGrams) {
        return "{\"idempotencyKey\":\"" + UUID.randomUUID() + "\",\"cropId\":\"" + cropId + "\",\"customerId\":\"" + customerId + "\""
                + (containerId == null ? "" : ",\"containerId\":\"" + containerId + "\"")
                + (count == null ? "" : ",\"containerCount\":" + count)
                + ",\"grossGrams\":" + grossGrams + "}";
    }

    private static String containerJson(String name, int tareGrams) {
        return "{\"name\":\"" + name + "\",\"icon\":\"TUB\",\"tareGrams\":" + tareGrams + "}";
    }

    private String idOf(HttpResponse<String> created) throws Exception {
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json.readTree(created.body()).get("id").asString();
    }

    private AppUser colleague(Role... roles) {
        return testUsers.createIn(gardener.getOrganisationId(), "Test Colleague", roles);
    }

    private BrowserSession loggedIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }
}
