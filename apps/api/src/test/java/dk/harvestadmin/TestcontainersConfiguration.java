package dk.harvestadmin;

import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * The PostgreSQL database of the integration tests.
 *
 * <p>Every Spring test context connects to the same container, started once for the whole test run,
 * so Flyway migrates it once and later contexts find the schema up to date (#141). Test classes do
 * not see each other's data, because every test creates its own organisation and users ({@code
 * TestUsers}). A test that needs an empty database declares its own container instead.
 *
 * <p>The container is not a Spring bean: a context that closes, or fails to start, would otherwise
 * stop it for every other context. Testcontainers removes it when the test JVM exits. Every cached
 * context keeps its own connection pool open, so the {@code test} profile keeps the pools small
 * ({@code application-test.properties}) to stay below PostgreSQL's limit of 100 connections.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

    public static final DockerImageName POSTGRES_IMAGE = DockerImageName.parse("postgres:18-alpine");

    private static final PostgreSQLContainer POSTGRES = startShared();

    private static PostgreSQLContainer startShared() {
        PostgreSQLContainer container = new PostgreSQLContainer(POSTGRES_IMAGE);
        container.start();
        return container;
    }

    @Bean
    JdbcConnectionDetails sharedPostgres() {
        return new JdbcConnectionDetails() {

            @Override
            public String getUsername() {
                return POSTGRES.getUsername();
            }

            @Override
            public String getPassword() {
                return POSTGRES.getPassword();
            }

            @Override
            public String getJdbcUrl() {
                return POSTGRES.getJdbcUrl();
            }
        };
    }
}
