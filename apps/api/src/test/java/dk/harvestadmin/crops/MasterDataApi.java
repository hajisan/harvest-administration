package dk.harvestadmin.crops;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestClock;
import dk.harvestadmin.TestcontainersConfiguration;
import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.BrowserSession;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Shared set-up for the US-MD-01 integration tests: the running application and a real PostgreSQL
 * database, called over HTTP with cookies and CSRF tokens as from the web app.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
abstract class MasterDataApi {

    static final String CROPS = "/api/v1/crops";
    static final String CATEGORIES = "/api/v1/categories";
    static final String PLANT_FAMILIES = "/api/v1/plant-families";
    static final String CONTAINERS = "/api/v1/containers";

    @LocalServerPort
    int port;

    @Autowired
    TestUsers testUsers;

    @Autowired
    ObjectMapper json;

    AppUser admin;
    BrowserSession adminBrowser;

    @BeforeEach
    void logInAsAdmin() throws Exception {
        admin = testUsers.create("Test Admin", Role.ADMIN);
        adminBrowser = loggedIn(admin);
    }

    /** Creates a record with the given JSON and returns its id. */
    String create(BrowserSession browser, String path, String body) throws Exception {
        HttpResponse<String> created = browser.post(path, body);
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json.readTree(created.body()).get("id").asString();
    }

    String category(String name) throws Exception {
        return create(adminBrowser, CATEGORIES, nameJson(name));
    }

    String plantFamily(String name) throws Exception {
        return create(adminBrowser, PLANT_FAMILIES, nameJson(name));
    }

    String container(String name, int tareGrams) throws Exception {
        return create(
                adminBrowser,
                CONTAINERS,
                "{\"name\":\"" + name + "\",\"icon\":\"CRATE\",\"tareGrams\":" + tareGrams + "}");
    }

    JsonNode list(BrowserSession browser, String path) throws Exception {
        HttpResponse<String> response = browser.get(path);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return json.readTree(response.body());
    }

    AppUser colleague(Role... roles) {
        return testUsers.createIn(admin.getOrganisationId(), "Test Colleague", roles);
    }

    BrowserSession otherOrganisationsAdmin() throws Exception {
        return loggedIn(testUsers.create("Other Admin", Role.ADMIN));
    }

    BrowserSession loggedIn(AppUser user) throws Exception {
        BrowserSession browser = new BrowserSession(port);
        assertThat(browser.login(user.getEmail(), TestUsers.PASSWORD).statusCode()).isEqualTo(200);
        return browser;
    }

    static String nameJson(String name) {
        return "{\"name\":\"" + name + "\"}";
    }
}
