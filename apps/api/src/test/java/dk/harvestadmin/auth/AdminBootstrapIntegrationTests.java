package dk.harvestadmin.auth;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.TestcontainersConfiguration;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.crypto.password.PasswordEncoder;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {
    "harvest.bootstrap.organisation-name=Example Farm",
    "harvest.bootstrap.admin-name=First Admin",
    "harvest.bootstrap.admin-email=Admin@Example.com",
    "harvest.bootstrap.admin-password=first-admin-password"
})
class AdminBootstrapIntegrationTests {

    @Autowired
    private AppUserRepository users;

    @Autowired
    private AdminBootstrap bootstrap;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    void createsFirstAdminWithHashedPasswordWhenNoUsersExist() {
        AppUser admin = users.findByEmail("admin@example.com").orElseThrow();

        assertThat(admin.getRoles()).isEqualTo(Set.of(Role.GARDENER, Role.ADMIN));
        assertThat(admin.getPasswordHash()).startsWith("{bcrypt}").doesNotContain("first-admin-password");
        assertThat(passwordEncoder.matches("first-admin-password", admin.getPasswordHash())).isTrue();
    }

    @Test
    void doesNothingWhenUsersAlreadyExist() {
        long before = users.count();

        bootstrap.run(null);

        assertThat(users.count()).isEqualTo(before);
    }
}
