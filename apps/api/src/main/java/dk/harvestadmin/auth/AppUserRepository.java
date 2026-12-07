package dk.harvestadmin.auth;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface AppUserRepository extends JpaRepository<AppUser, UUID> {

    /** Matches the case-insensitive unique index on {@code lower(email)}. */
    @Query("select u from AppUser u where lower(u.email) = lower(:email)")
    Optional<AppUser> findByEmail(String email);

    /** A user only if they belong to the given organisation (ADR-0005). */
    Optional<AppUser> findByIdAndOrganisationId(UUID id, UUID organisationId);

    List<AppUser> findByOrganisationIdOrderByNameAscEmailAsc(UUID organisationId);
}
