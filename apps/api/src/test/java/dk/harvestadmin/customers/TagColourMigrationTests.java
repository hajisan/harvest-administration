package dk.harvestadmin.customers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * V17 gives every existing customer a tag colour (US-MD-07). Runs the real migrations up to V16,
 * inserts customers as they were before, and then migrates to V17.
 */
class TagColourMigrationTests {

    private static final PostgreSQLContainer POSTGRES =
            new PostgreSQLContainer(DockerImageName.parse("postgres:18-alpine"));

    private static DriverManagerDataSource dataSource;
    private JdbcClient jdbc;

    @BeforeAll
    static void startDatabase() {
        POSTGRES.start();
        dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    }

    @AfterAll
    static void stopDatabase() {
        POSTGRES.stop();
    }

    @BeforeEach
    void databaseBeforeTagColours() {
        flywayTo("16").clean();
        flywayTo("16").migrate();
        jdbc = JdbcClient.create(dataSource);
    }

    /** Invoiced customers first, then by name, active ones before archived ones, per organisation. */
    @Test
    void existingCustomersGetPaletteColoursInvoicedFirstThenByName() {
        UUID farm = organisation();
        UUID shop = customer(farm, "Farm shop", false, false);
        UUID restaurantB = customer(farm, "restaurant B", true, false);
        UUID restaurantA = customer(farm, "Restaurant A", true, false);
        UUID oldRestaurant = customer(farm, "Old restaurant", true, true);

        flywayTo("17").migrate();

        assertThat(colours())
                .containsEntry(restaurantA, "BLAABAER")
                .containsEntry(restaurantB, "KOBBER")
                .containsEntry(shop, "HINDBAER")
                .containsEntry(oldRestaurant, "BLAABAER");
    }

    /** Every organisation starts from the palette's first colour, so imported customers get one too. */
    @Test
    void eachOrganisationIsFilledOnItsOwn() {
        UUID first = customer(organisation(), "Restaurant A", true, false);
        UUID second = customer(organisation(), "Restaurant A", true, false);

        flywayTo("17").migrate();

        assertThat(colours()).containsEntry(first, "BLAABAER").containsEntry(second, "BLAABAER");
    }

    /** More than eight active customers cannot all get their own colour, so the migration stops. */
    @Test
    void moreThanEightActiveCustomersStopTheMigration() {
        UUID farm = organisation();
        for (int number = 1; number <= 9; number++) {
            customer(farm, "Restaurant " + number, true, false);
        }

        assertThatThrownBy(() -> flywayTo("17").migrate()).hasMessageContaining("more than eight active customers");
    }

    private Flyway flywayTo(String version) {
        return Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .target(version)
                .cleanDisabled(false)
                .load();
    }

    private UUID organisation() {
        return jdbc.sql("INSERT INTO organisation (name) VALUES ('Example Farm') RETURNING id")
                .query(UUID.class)
                .single();
    }

    private UUID customer(UUID organisationId, String name, boolean invoiced, boolean archived) {
        return jdbc.sql("INSERT INTO customer (organisation_id, name, invoiced, archived) VALUES (?, ?, ?, ?) RETURNING id")
                .params(organisationId, name, invoiced, archived)
                .query(UUID.class)
                .single();
    }

    private Map<UUID, String> colours() {
        return jdbc.sql("SELECT id, tag_colour FROM customer").query().listOfRows().stream()
                .collect(Collectors.toMap(row -> (UUID) row.get("id"), row -> (String) row.get("tag_colour")));
    }
}
