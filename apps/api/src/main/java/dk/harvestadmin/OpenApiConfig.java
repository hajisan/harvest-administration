package dk.harvestadmin;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.servers.Server;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Fixed metadata for the OpenAPI document, the API contract (ADR-0003).
 *
 * <p>The server is "/" because the web app and the API share one origin. Without it, springdoc
 * writes the URL of the incoming request (host and port) into the document, which would make the
 * committed contract file differ between machines. The version is the API version in the path,
 * not the release version, so a release does not change the contract.
 */
@Configuration
class OpenApiConfig {

    @Bean
    OpenAPI apiDocument() {
        return new OpenAPI()
                .info(new Info().title("Harvest administration API").version("v1"))
                .addServersItem(new Server().url("/"));
    }
}
