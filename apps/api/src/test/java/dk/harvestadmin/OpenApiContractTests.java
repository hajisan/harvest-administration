package dk.harvestadmin;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.auth.TestUsers;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Writes the OpenAPI document to {@code apps/api/openapi.json}, the API contract that the web app
 * generates its types from (ADR-0003).
 *
 * <p>The file is committed, so every change to the contract shows up in the pull request. CI runs
 * this test and fails if the file in the repository differs from what the code produces. The file
 * must therefore be stable: keys are sorted and nothing from the test environment ends up in it.
 */
@Import({TestcontainersConfiguration.class, TestUsers.class, TestClock.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class OpenApiContractTests {

    /** Maven runs the tests with the module directory as working directory. */
    static final Path CONTRACT_FILE = Path.of("openapi.json");

    private static final JsonMapper SORTED_PRETTY_JSON = JsonMapper.builder()
            .enable(SerializationFeature.INDENT_OUTPUT)
            .enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
            .build();

    @LocalServerPort
    private int port;

    @Test
    void writesStableOpenApiDocumentToContractFile() throws Exception {
        Map<String, Object> document = SORTED_PRETTY_JSON.readValue(fetchApiDocs(), new TypeReference<>() {});

        String contract = SORTED_PRETTY_JSON.writeValueAsString(document) + "\n";
        Files.writeString(CONTRACT_FILE, contract, StandardCharsets.UTF_8);

        assertThat(document.get("servers")).isEqualTo(List.of(Map.of("url", "/")));
        assertThat(contract).doesNotContain("localhost").doesNotContain(":" + port);
    }

    private String fetchApiDocs() throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/v3/api-docs"))
                .GET()
                .build();
        HttpResponse<String> response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(200);
        return response.body();
    }
}
