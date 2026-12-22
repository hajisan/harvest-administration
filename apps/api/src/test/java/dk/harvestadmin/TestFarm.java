package dk.harvestadmin;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * A fictional organisation with something in every table, made through the API in the week of
 * {@link #TODAY}. Two farms have the same crops, days and weeks, so what belongs to one of them can
 * only be told apart by its ids, its {@link #label} in every name and its {@link Figures}.
 */
final class TestFarm {

    /** A Wednesday, in ISO week 31. The test class must have it as its {@link FixedTime}. */
    static final String TODAY = "2030-07-31";

    /** Weights and amounts that no other farm in the test has, and that are easy to find in an answer. */
    record Figures(int tareGrams, int grossGrams, String price, String customerPrice, String linePrice, String fee) {

        List<BigDecimal> all() {
            return List.of(
                    BigDecimal.valueOf(tareGrams),
                    BigDecimal.valueOf(grossGrams),
                    new BigDecimal(price),
                    new BigDecimal(customerPrice),
                    new BigDecimal(linePrice),
                    new BigDecimal(fee));
        }
    }

    final String label;
    final Figures figures;
    final UUID organisation;
    final Map<Role, BrowserSession> browsers;

    String restaurant;
    String cropPrice;
    String customerPrice;
    String plan;
    String weighing;

    private final ObjectMapper json;
    private final BrowserSession admin;
    private final BrowserSession gardener;
    private final BrowserSession kitchen;
    private final AppUser kitchenUser;

    TestFarm(String label, Figures figures, int port, TestUsers users, ObjectMapper json) throws Exception {
        this.label = label;
        this.figures = figures;
        this.json = json;
        AppUser adminUser = users.create(label + " admin", Role.ADMIN);
        organisation = adminUser.getOrganisationId();
        kitchenUser = users.createIn(organisation, label + " kitchen", Role.KITCHEN);
        admin = logIn(port, adminUser);
        gardener = logIn(port, users.createIn(organisation, label + " gardener", Role.GARDENER));
        kitchen = logIn(port, kitchenUser);
        browsers = Map.of(Role.ADMIN, admin, Role.GARDENER, gardener, Role.KITCHEN, kitchen);
    }

    /** Fills every table that holds an organisation's data. */
    void fill() throws Exception {
        // Master data, with an archived crop and customer, which some lists include.
        ok(admin.put("/api/v1/organisation/organic-cert-number", "{\"organicCertNumber\":\"" + label + "-000\"}"));
        String category = id(admin.post("/api/v1/categories", named("category")));
        String family = id(admin.post("/api/v1/plant-families", named("family")));
        String crate = id(admin.post(
                "/api/v1/containers", named("crate", "\"icon\":\"CRATE\",\"tareGrams\":" + figures.tareGrams())));
        ok(admin.post(
                "/api/v1/containers",
                named("half crate", "\"icon\":\"LOW_CRATE\",\"tareGrams\":700,\"countsAs\":{\"containerId\":\"" + crate
                        + "\",\"numerator\":1,\"denominator\":2}")));
        String cropFields = "\"categoryId\":\"" + category + "\",\"plantFamilyId\":\"" + family
                + "\",\"containerIds\":[\"" + crate + "\"]";
        String spinach = id(admin.post("/api/v1/crops", named("spinach", cropFields)));
        String unpriced = id(admin.post("/api/v1/crops", named("crop without a price", cropFields)));
        String archivedCrop = id(admin.post("/api/v1/crops", named("archived crop", cropFields)));
        ok(admin.post("/api/v1/crops/" + archivedCrop + "/archive", ""));
        restaurant = id(admin.post(
                "/api/v1/customers", named("restaurant", "\"invoiced\":true,\"deliveryFeeApplies\":true")));
        String archivedCustomer = id(admin.post("/api/v1/customers", named("archived customer", "\"invoiced\":true")));
        ok(admin.post("/api/v1/customers/" + archivedCustomer + "/archive", ""));
        ok(admin.post("/api/v1/seasons?year=2030", named("season", "\"fromWeek\":20,\"toWeek\":40")));
        ok(admin.put("/api/v1/users/" + kitchenUser.getId() + "/customer", "{\"customerId\":\"" + restaurant + "\"}"));

        // Prices and the delivery fee's amount.
        String from = "\"fromYear\":2030,\"fromWeek\":20,\"pricePerKg\":";
        cropPrice = id(admin.post("/api/v1/crop-prices", "{\"cropId\":\"" + spinach + "\"," + from + figures.price() + "}"));
        customerPrice = id(admin.post(
                "/api/v1/customer-prices",
                "{\"cropId\":\"" + spinach + "\",\"customerId\":\"" + restaurant + "\"," + from + figures.customerPrice()
                        + "}"));
        ok(admin.put("/api/v1/delivery-fee-rates/2030-01-01", "{\"amount\":" + figures.fee() + "}"));

        // The week's plan, two orders for today, one of them harvested and partly weighed.
        plan = id(gardener.post("/api/v1/harvest-plans", "{\"isoYear\":2030,\"isoWeek\":31}"));
        String quantity = "\"containerCount\":2,\"containerId\":\"" + crate + "\",\"note\":\"" + label + " note\"";
        String item = id(gardener.post(
                "/api/v1/harvest-plans/" + plan + "/items",
                "{\"cropId\":\"" + spinach + "\",\"status\":\"IN_SEASON\"," + quantity + "}"));
        JsonNode row = ok(kitchen.put(
                "/api/v1/orders/items/" + item + "/days/" + TODAY, "{\"lines\":[{" + quantity + "},{" + quantity + "}]}"));
        String line = "/api/v1/todays-harvest/lines/" + row.get("lines").get(0).get("id").asString();
        ok(gardener.put(line + "/harvested", "{\"harvested\":true}"));
        String onScale = "\"idempotencyKey\":\"%s\",\"containerId\":\"" + crate
                + "\",\"containerCount\":1,\"grossGrams\":" + figures.grossGrams();
        ok(gardener.post(line + "/weighings", "{" + onScale.formatted(UUID.randomUUID()) + "}"));

        // A corrected weighing without a price, a line without a weighing and the day's delivery fee.
        String direct = "\"cropId\":\"" + unpriced + "\",\"customerId\":\"" + restaurant + "\"";
        weighing = id(gardener.post(
                "/api/v1/weighings",
                "{" + onScale.formatted(UUID.randomUUID()) + "," + direct + ",\"weighedOn\":\"" + TODAY + "\"}"));
        ok(gardener.put("/api/v1/weighings/" + weighing, "{" + direct + ",\"grossGrams\":" + figures.grossGrams() + "}"));
        ok(gardener.post(
                "/api/v1/unweighed-lines",
                "{\"idempotencyKey\":\"" + UUID.randomUUID() + "\",\"customerId\":\"" + restaurant + "\",\"lineDate\":\""
                        + TODAY + "\",\"source\":\"VEJNING\",\"description\":\"" + label
                        + " flowers\",\"quantity\":3,\"unitPrice\":" + figures.linePrice() + "}"));
        ok(gardener.put("/api/v1/delivery-fees/" + restaurant + "/" + TODAY, ""));
    }

    private String named(String what) {
        return "{\"name\":\"" + label + " " + what + "\"}";
    }

    private String named(String what, String fields) {
        return "{\"name\":\"" + label + " " + what + "\"," + fields + "}";
    }

    private String id(HttpResponse<String> response) {
        return ok(response).get("id").asString();
    }

    private JsonNode ok(HttpResponse<String> response) {
        assertThat(response.statusCode())
                .as(response.request().method() + " " + response.uri() + " " + response.body())
                .isBetween(200, 299);
        return response.body().isEmpty() ? null : json.readTree(response.body());
    }

    private static BrowserSession logIn(int port, AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }
}
