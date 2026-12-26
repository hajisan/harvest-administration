package dk.harvestadmin.customers;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.net.http.HttpResponse;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * US-MD-02 against the running application and a real PostgreSQL database, over HTTP with cookies
 * and CSRF tokens as from the web app. Roles and organisation scope follow US-AU-04.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CustomerIntegrationTests {

    private static final String CUSTOMERS = "/api/v1/customers";
    private static final String ALL_CUSTOMERS = CUSTOMERS + "?includeArchived=true";

    @LocalServerPort
    private int port;

    @Autowired
    private TestUsers testUsers;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private ObjectMapper json;

    private AppUser admin;
    private BrowserSession adminBrowser;

    @BeforeEach
    void logInAsAdmin() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
    }

    /** AC1: the customer list shows every customer, and each can be invoiced or not. */
    @Nested
    class CustomerList {

        @Test
        void listShowsEveryCustomerWithItsInvoicedFlag() throws Exception {
            create("Restaurant A", true);
            create("Restaurant B", true);
            create("Farm shop", false);

            JsonNode list = json.readTree(adminBrowser.get(CUSTOMERS).body());

            assertThat(names(list)).containsExactly("Farm shop", "Restaurant A", "Restaurant B");
            assertThat(list.get(0).get("invoiced").asBoolean()).isFalse();
            assertThat(list.get(1).get("invoiced").asBoolean()).isTrue();
            assertThat(list.get(2).get("invoiced").asBoolean()).isTrue();
        }

        @Test
        void customerCanBeMarkedInvoicedAndNotInvoiced() throws Exception {
            String farmShop = create("Farm shop", false);

            HttpResponse<String> invoiced = adminBrowser.put(path(farmShop), customerJson("Farm shop", true));
            assertThat(invoiced.statusCode()).isEqualTo(200);
            assertThat(json.readTree(invoiced.body()).get("invoiced").asBoolean()).isTrue();

            adminBrowser.put(path(farmShop), customerJson("Farm shop", false));
            assertThat(json.readTree(adminBrowser.get(CUSTOMERS).body()).get(0).get("invoiced").asBoolean())
                    .isFalse();
        }

        @Test
        void adminRenamesCustomer() throws Exception {
            String id = create("Restaurant A", true);

            HttpResponse<String> renamed = adminBrowser.put(path(id), customerJson(" Restaurant C ", true));

            assertThat(renamed.statusCode()).isEqualTo(200);
            assertThat(json.readTree(renamed.body()).get("name").asString()).isEqualTo("Restaurant C");
        }

        @Test
        void missingNameOrInvoicedIsRejected() throws Exception {
            assertThat(adminBrowser.post(CUSTOMERS, customerJson("  ", true)).statusCode()).isEqualTo(400);
            assertThat(adminBrowser.post(CUSTOMERS, "{\"name\":\"Restaurant A\"}").statusCode()).isEqualTo(400);
            assertThat(json.readTree(adminBrowser.get(ALL_CUSTOMERS).body())).isEmpty();
        }

        @Test
        void nameThatExistsInAnyCaseIsRejectedWithConflict() throws Exception {
            create("Restaurant A", true);
            String restaurantB = create("Restaurant B", true);

            assertThat(adminBrowser.post(CUSTOMERS, customerJson("restaurant a", false)).statusCode())
                    .isEqualTo(409);
            assertThat(adminBrowser.put(path(restaurantB), customerJson("RESTAURANT A", true)).statusCode())
                    .isEqualTo(409);
        }

        @Test
        void changeKeepingItsOwnNameInAnotherCaseIsAllowed() throws Exception {
            String id = create("Farm shop", false);

            assertThat(adminBrowser.put(path(id), customerJson("Farm Shop", false)).statusCode())
                    .isEqualTo(200);
        }
    }

    /** AC2: a new customer can be chosen by everyone who weighs, prices and looks at the overview. */
    @Nested
    class NewCustomer {

        @Test
        void createdCustomerCanBeChosenByEveryRole() throws Exception {
            HttpResponse<String> created = adminBrowser.post(CUSTOMERS, customerJson("Restaurant A", true));

            assertThat(created.statusCode()).isEqualTo(201);
            String id = json.readTree(created.body()).get("id").asString();
            for (Role role : Role.values()) {
                JsonNode choices = json.readTree(loggedIn(colleague(role)).get(CUSTOMERS).body());
                assertThat(ids(choices)).as(role.name()).containsExactly(id);
            }
        }
    }

    /** AC3: an archived customer disappears from choices, but is kept with its history. */
    @Nested
    class Archive {

        @Test
        void archivedCustomerDisappearsFromChoicesButIsKept() throws Exception {
            String restaurantB = create("Restaurant B", true);
            create("Restaurant A", true);

            HttpResponse<String> archived = adminBrowser.post(path(restaurantB) + "/archive", "");

            assertThat(archived.statusCode()).isEqualTo(200);
            assertThat(json.readTree(archived.body()).get("archived").asBoolean()).isTrue();
            assertThat(names(json.readTree(loggedIn(colleague(Role.GARDENER)).get(CUSTOMERS).body())))
                    .containsExactly("Restaurant A");
            JsonNode all = json.readTree(adminBrowser.get(ALL_CUSTOMERS).body());
            assertThat(names(all)).containsExactly("Restaurant A", "Restaurant B");
            assertThat(all.get(1).get("archived").asBoolean()).isTrue();
            assertThat(all.get(1).get("invoiced").asBoolean()).isTrue();
        }

        @Test
        void archivedCustomerKeepsItsLinkedKitchenUser() throws Exception {
            String restaurantB = create("Restaurant B", true);
            AppUser kitchen = colleague(Role.KITCHEN);
            assertThat(adminBrowser
                            .put("/api/v1/users/" + kitchen.getId() + "/customer", customerIdJson(restaurantB))
                            .statusCode())
                    .isEqualTo(200);

            adminBrowser.post(path(restaurantB) + "/archive", "");

            assertThat(customerIdInDatabase(kitchen)).isEqualTo(UUID.fromString(restaurantB));
        }

        @Test
        void archivedCustomerCanBeRestored() throws Exception {
            String id = create("Restaurant B", true);
            adminBrowser.post(path(id) + "/archive", "");

            HttpResponse<String> restored = adminBrowser.post(path(id) + "/restore", "");

            assertThat(restored.statusCode()).isEqualTo(200);
            assertThat(ids(json.readTree(adminBrowser.get(CUSTOMERS).body()))).containsExactly(id);
        }

        @Test
        void archivedCustomerKeepsItsNameSoANewOneCannotTakeIt() throws Exception {
            String id = create("Restaurant B", true);
            adminBrowser.post(path(id) + "/archive", "");

            assertThat(adminBrowser.post(CUSTOMERS, customerJson("Restaurant B", true)).statusCode())
                    .isEqualTo(409);
        }
    }

    /** AC5 and US-AU-04: only ADMIN creates and changes customers, every role reads them. */
    @Nested
    class Roles {

        @Test
        void kitchenCannotCreateOrChangeCustomers() throws Exception {
            assertCannotCreateOrChange(loggedIn(colleague(Role.KITCHEN)));
        }

        @Test
        void gardenerWithoutAdminCannotCreateOrChangeCustomers() throws Exception {
            assertCannotCreateOrChange(loggedIn(colleague(Role.GARDENER)));
        }

        @Test
        void gardenerWhoIsAlsoAdminCanCreateCustomers() throws Exception {
            BrowserSession gardenerAdmin = loggedIn(colleague(Role.GARDENER, Role.ADMIN));

            assertThat(gardenerAdmin.post(CUSTOMERS, customerJson("Restaurant A", true)).statusCode())
                    .isEqualTo(201);
        }

        @Test
        void everyRoleCanReadCustomers() throws Exception {
            create("Restaurant A", true);

            for (Role role : Role.values()) {
                HttpResponse<String> list = loggedIn(colleague(role)).get(CUSTOMERS);
                assertThat(list.statusCode()).as(role.name()).isEqualTo(200);
                assertThat(list.body()).as(role.name()).contains("\"name\":\"Restaurant A\"");
            }
        }

        @Test
        void userWithTemporaryPasswordCannotReadCustomers() throws Exception {
            AppUser newcomer = colleague(Role.GARDENER);
            testUsers.requirePasswordChange(newcomer);

            assertThat(loggedIn(newcomer).get(CUSTOMERS).statusCode()).isEqualTo(403);
        }

        @Test
        void anonymousUserCannotReadCustomers() throws Exception {
            assertThat(new BrowserSession(port).get(CUSTOMERS).statusCode()).isEqualTo(401);
        }

        @Test
        void createWithoutCsrfTokenIsRejected() throws Exception {
            assertThat(adminBrowser
                            .postWithCsrfHeader(CUSTOMERS, customerJson("Restaurant A", true), null)
                            .statusCode())
                    .isEqualTo(403);
        }

        private void assertCannotCreateOrChange(BrowserSession browser) throws Exception {
            String id = create("Restaurant A", true);

            List<HttpResponse<String>> attempts = List.of(
                    browser.post(CUSTOMERS, customerJson("Restaurant B", true)),
                    browser.put(path(id), customerJson("Restaurant A", false)),
                    browser.post(path(id) + "/archive", ""),
                    browser.post(path(id) + "/restore", ""));

            assertThat(attempts).allSatisfy(response -> assertThat(response.statusCode()).isEqualTo(403));
            JsonNode stored = json.readTree(adminBrowser.get(ALL_CUSTOMERS).body());
            assertThat(names(stored)).containsExactly("Restaurant A");
            assertThat(stored.get(0).get("invoiced").asBoolean()).isTrue();
            assertThat(stored.get(0).get("archived").asBoolean()).isFalse();
        }
    }

    /** US-AU-04: customers from another organisation give 404 and are never listed. */
    @Nested
    class OrganisationScope {

        @Test
        void otherOrganisationsCustomersAreNeverListed() throws Exception {
            loggedIn(testUsers.create("Other Admin", Role.ADMIN)).post(CUSTOMERS, customerJson("Other farm shop", false));
            create("Restaurant A", true);

            assertThat(names(json.readTree(adminBrowser.get(ALL_CUSTOMERS).body()))).containsExactly("Restaurant A");
        }

        @Test
        void otherOrganisationsCustomerIsNotFound() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String othersId = json.readTree(otherAdmin
                            .post(CUSTOMERS, customerJson("Other restaurant", true))
                            .body())
                    .get("id")
                    .asString();

            assertThat(adminBrowser.put(path(othersId), customerJson("Mine", false)).statusCode())
                    .isEqualTo(404);
            assertThat(adminBrowser.post(path(othersId) + "/archive", "").statusCode()).isEqualTo(404);
            assertThat(adminBrowser.post(path(othersId) + "/restore", "").statusCode()).isEqualTo(404);
            JsonNode theirs = json.readTree(otherAdmin.get(CUSTOMERS).body()).get(0);
            assertThat(theirs.get("name").asString()).isEqualTo("Other restaurant");
            assertThat(theirs.get("archived").asBoolean()).isFalse();
        }

        @Test
        void sameNameInAnotherOrganisationIsAllowed() throws Exception {
            loggedIn(testUsers.create("Other Admin", Role.ADMIN)).post(CUSTOMERS, customerJson("Restaurant A", true));

            assertThat(adminBrowser.post(CUSTOMERS, customerJson("Restaurant A", true)).statusCode())
                    .isEqualTo(201);
        }

        @Test
        void unknownCustomerIsNotFound() throws Exception {
            assertThat(adminBrowser.put(path(UUID.randomUUID().toString()), customerJson("Restaurant A", true))
                            .statusCode())
                    .isEqualTo(404);
        }
    }

    /** US-MD-07: each active customer has its own tag colour from the palette of eight (BR-14). */
    @Nested
    class TagColours {

        /** AC1: the administrator chooses the colour when creating and when changing a customer. */
        @Test
        void adminChoosesTagColourOnCreateAndChange() throws Exception {
            HttpResponse<String> created =
                    adminBrowser.post(CUSTOMERS, customerJson("Restaurant A", true, "FJORD"));
            assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
            assertThat(colour(json.readTree(created.body()))).isEqualTo("FJORD");
            String id = json.readTree(created.body()).get("id").asString();

            HttpResponse<String> changed = adminBrowser.put(path(id), customerJson("Restaurant A", true, "LYNG"));

            assertThat(changed.statusCode()).isEqualTo(200);
            assertThat(colour(json.readTree(adminBrowser.get(CUSTOMERS).body()).get(0))).isEqualTo("LYNG");
        }

        /** AC1: every role reads the colour, because the tag is shown everywhere the customer is. */
        @Test
        void everyRoleReadsTheTagColour() throws Exception {
            createWithColour("Restaurant A", true, "MULD");

            for (Role role : Role.values()) {
                JsonNode list = json.readTree(loggedIn(colleague(role)).get(CUSTOMERS).body());
                assertThat(colour(list.get(0))).as(role.name()).isEqualTo("MULD");
            }
        }

        @Test
        void changeWithoutColourKeepsTheCustomersOwn() throws Exception {
            String id = createWithColour("Restaurant A", true, "HIMMEL");

            HttpResponse<String> changed = adminBrowser.put(path(id), customerJson("Restaurant C", true));

            assertThat(colour(json.readTree(changed.body()))).isEqualTo("HIMMEL");
        }

        @Test
        void unknownColourIsRejected() throws Exception {
            assertThat(adminBrowser.post(CUSTOMERS, customerJson("Restaurant A", true, "GREEN")).statusCode())
                    .isEqualTo(400);
            assertThat(json.readTree(adminBrowser.get(ALL_CUSTOMERS).body())).isEmpty();
        }

        /** AC2: without a chosen colour, the first one in palette order that no active customer has. */
        @Test
        void customerWithoutColourGetsFirstFreeColour() throws Exception {
            createWithColour("Restaurant A", true, "BLAABAER");
            createWithColour("Restaurant B", true, "HINDBAER");

            HttpResponse<String> created = adminBrowser.post(CUSTOMERS, customerJson("Farm shop", false));

            assertThat(colour(json.readTree(created.body()))).isEqualTo("KOBBER");
        }

        /** AC2: an archived customer does not occupy its colour. */
        @Test
        void archivedCustomersColourIsFreeForANewCustomer() throws Exception {
            String archived = createWithColour("Restaurant A", true, "BLAABAER");
            adminBrowser.post(path(archived) + "/archive", "");

            assertThat(colour(json.readTree(adminBrowser.post(CUSTOMERS, customerJson("Restaurant B", true)).body())))
                    .isEqualTo("BLAABAER");
            assertThat(adminBrowser.post(CUSTOMERS, customerJson("Farm shop", false, "BLAABAER")).statusCode())
                    .isEqualTo(409);
        }

        /** AC3: a colour another active customer has is rejected with a clear message. */
        @Test
        void takenColourIsRejectedWithConflict() throws Exception {
            createWithColour("Restaurant A", true, "KOBBER");
            String restaurantB = createWithColour("Restaurant B", true, "FJORD");

            HttpResponse<String> newOne = adminBrowser.post(CUSTOMERS, customerJson("Farm shop", false, "KOBBER"));
            HttpResponse<String> changed = adminBrowser.put(path(restaurantB), customerJson("Restaurant B", true, "KOBBER"));

            assertThat(newOne.statusCode()).isEqualTo(409);
            assertThat(detail(newOne)).isEqualTo(CustomerService.COLOUR_TAKEN);
            assertThat(changed.statusCode()).isEqualTo(409);
            assertThat(detail(changed)).isEqualTo(CustomerService.COLOUR_TAKEN);
            assertThat(colour(json.readTree(adminBrowser.get(CUSTOMERS).body()).get(1))).isEqualTo("FJORD");
        }

        @Test
        void customerMayKeepItsOwnColourWhenChanged() throws Exception {
            String id = createWithColour("Restaurant A", true, "KOBBER");

            assertThat(adminBrowser.put(path(id), customerJson("Restaurant A", false, "KOBBER")).statusCode())
                    .isEqualTo(200);
        }

        /** AC4: eight active customers take every colour, so a ninth is rejected. */
        @Test
        void ninthActiveCustomerIsRejected() throws Exception {
            createEightActiveCustomers();

            HttpResponse<String> ninth = adminBrowser.post(CUSTOMERS, customerJson("Restaurant 9", true));
            HttpResponse<String> ninthWithColour =
                    adminBrowser.post(CUSTOMERS, customerJson("Restaurant 10", true, "SOLSIKKE"));

            assertThat(ninth.statusCode()).isEqualTo(409);
            assertThat(detail(ninth)).isEqualTo(CustomerService.TOO_MANY_ACTIVE);
            assertThat(ninthWithColour.statusCode()).isEqualTo(409);
            assertThat(detail(ninthWithColour)).isEqualTo(CustomerService.TOO_MANY_ACTIVE);
            assertThat(json.readTree(adminBrowser.get(ALL_CUSTOMERS).body())).hasSize(8);
        }

        /** AC4: archiving one of eight makes room for a new customer. */
        @Test
        void archivingOneOfEightMakesRoomForANewCustomer() throws Exception {
            List<String> eight = createEightActiveCustomers();
            adminBrowser.post(path(eight.get(2)) + "/archive", "");

            HttpResponse<String> created = adminBrowser.post(CUSTOMERS, customerJson("Restaurant 9", true));

            assertThat(created.statusCode()).isEqualTo(201);
            assertThat(colour(json.readTree(created.body()))).isEqualTo("HINDBAER");
        }

        /** Restoring: the customer keeps its colour while it is free. */
        @Test
        void restoredCustomerKeepsItsColourWhenFree() throws Exception {
            String id = createWithColour("Restaurant A", true, "LYNG");
            adminBrowser.post(path(id) + "/archive", "");

            HttpResponse<String> restored = adminBrowser.post(path(id) + "/restore", "");

            assertThat(colour(json.readTree(restored.body()))).isEqualTo("LYNG");
        }

        /** Restoring: another customer has taken the colour, so it gets the first free one. */
        @Test
        void restoredCustomerGetsFirstFreeColourWhenItsOwnIsTaken() throws Exception {
            createWithColour("Restaurant B", true, "BLAABAER");
            String id = createWithColour("Restaurant A", true, "LYNG");
            adminBrowser.post(path(id) + "/archive", "");
            createWithColour("Farm shop", false, "LYNG");

            HttpResponse<String> restored = adminBrowser.post(path(id) + "/restore", "");

            assertThat(restored.statusCode()).isEqualTo(200);
            assertThat(colour(json.readTree(restored.body()))).isEqualTo("KOBBER");
        }

        /** Restoring: with eight active customers there is no room, and the customer stays archived. */
        @Test
        void restoringWhenEightAreActiveIsRejected() throws Exception {
            String archived = create("Restaurant 0", true);
            adminBrowser.post(path(archived) + "/archive", "");
            createEightActiveCustomers();

            HttpResponse<String> restored = adminBrowser.post(path(archived) + "/restore", "");

            assertThat(restored.statusCode()).isEqualTo(409);
            assertThat(detail(restored)).isEqualTo(CustomerService.TOO_MANY_ACTIVE);
            JsonNode all = json.readTree(adminBrowser.get(ALL_CUSTOMERS).body());
            assertThat(all.get(0).get("archived").asBoolean()).isTrue();
        }

        /** AC5: only an administrator changes the tag. */
        @Test
        void kitchenCannotChangeTag() throws Exception {
            assertCannotChangeTag(loggedIn(colleague(Role.KITCHEN)));
        }

        /** AC5: a gardener without the administrator role cannot either. */
        @Test
        void gardenerWithoutAdminCannotChangeTag() throws Exception {
            assertCannotChangeTag(loggedIn(colleague(Role.GARDENER)));
        }

        /** AC5: a customer in another organisation is not found. */
        @Test
        void otherOrganisationsCustomerTagCannotBeChanged() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            String othersId = json.readTree(otherAdmin
                            .post(CUSTOMERS, customerJson("Other restaurant", true, "KOBBER"))
                            .body())
                    .get("id")
                    .asString();

            assertThat(adminBrowser.put(path(othersId), customerJson("Other restaurant", true, "FJORD")).statusCode())
                    .isEqualTo(404);
            assertThat(colour(json.readTree(otherAdmin.get(CUSTOMERS).body()).get(0))).isEqualTo("KOBBER");
        }

        /** AC5: another organisation's colours do not count when colours are given in mine. */
        @Test
        void otherOrganisationsColoursDoNotCount() throws Exception {
            BrowserSession otherAdmin = loggedIn(testUsers.create("Other Admin", Role.ADMIN));
            for (String colour : List.of("BLAABAER", "KOBBER", "HINDBAER")) {
                otherAdmin.post(CUSTOMERS, customerJson("Other " + colour, true, colour));
            }

            HttpResponse<String> first = adminBrowser.post(CUSTOMERS, customerJson("Restaurant A", true));
            HttpResponse<String> chosen = adminBrowser.post(CUSTOMERS, customerJson("Restaurant B", true, "KOBBER"));

            assertThat(colour(json.readTree(first.body()))).isEqualTo("BLAABAER");
            assertThat(chosen.statusCode()).isEqualTo(201);
        }

        private void assertCannotChangeTag(BrowserSession browser) throws Exception {
            String id = createWithColour("Restaurant A", true, "FJORD");

            assertThat(browser.put(path(id), customerJson("Restaurant A", true, "LYNG")).statusCode())
                    .isEqualTo(403);
            assertThat(browser.post(CUSTOMERS, customerJson("Restaurant B", true, "MULD")).statusCode())
                    .isEqualTo(403);
            assertThat(colour(json.readTree(adminBrowser.get(ALL_CUSTOMERS).body()).get(0))).isEqualTo("FJORD");
            assertThat(json.readTree(adminBrowser.get(ALL_CUSTOMERS).body())).hasSize(1);
        }

        private List<String> createEightActiveCustomers() throws Exception {
            List<String> ids = new ArrayList<>();
            for (int number = 1; number <= 8; number++) {
                ids.add(create("Restaurant " + number, true));
            }
            return ids;
        }

        private String createWithColour(String name, boolean invoiced, String colour) throws Exception {
            HttpResponse<String> created = adminBrowser.post(CUSTOMERS, customerJson(name, invoiced, colour));
            assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
            return json.readTree(created.body()).get("id").asString();
        }

        private String detail(HttpResponse<String> response) {
            return json.readTree(response.body()).get("detail").asString();
        }

        private static String colour(JsonNode customer) {
            return customer.get("tagColour").asString();
        }
    }

    private String create(String name, boolean invoiced) throws Exception {
        HttpResponse<String> created = adminBrowser.post(CUSTOMERS, customerJson(name, invoiced));
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json.readTree(created.body()).get("id").asString();
    }

    private AppUser colleague(Role... roles) {
        return testUsers.createIn(admin.getOrganisationId(), "Test Colleague", roles);
    }

    private BrowserSession loggedIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }

    private UUID customerIdInDatabase(AppUser user) {
        // A row with NULL, not a missing row: single() would reject the null value.
        return (UUID) jdbc.sql("SELECT customer_id FROM app_user WHERE id = ?")
                .param(user.getId())
                .query()
                .singleRow()
                .get("customer_id");
    }

    private static List<String> names(JsonNode list) {
        List<String> names = new ArrayList<>();
        list.forEach(customer -> names.add(customer.get("name").asString()));
        return names;
    }

    private static List<String> ids(JsonNode list) {
        List<String> ids = new ArrayList<>();
        list.forEach(customer -> ids.add(customer.get("id").asString()));
        return ids;
    }

    private static String path(String id) {
        return CUSTOMERS + "/" + id;
    }

    private static String customerJson(String name, boolean invoiced) {
        return "{\"name\":\"" + name + "\",\"invoiced\":" + invoiced + "}";
    }

    private static String customerJson(String name, boolean invoiced, String tagColour) {
        return "{\"name\":\"" + name + "\",\"invoiced\":" + invoiced + ",\"tagColour\":\"" + tagColour + "\"}";
    }

    private static String customerIdJson(String customerId) {
        return "{\"customerId\":\"" + customerId + "\"}";
    }
}
