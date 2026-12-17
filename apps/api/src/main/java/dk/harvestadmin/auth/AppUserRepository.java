package dk.harvestadmin.auth;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/**
 * Users in the database. Public, because user administration ({@code dk.harvestadmin.users}) owns
 * no entity of its own and works on {@link AppUser} directly (ADR-0009).
 */
public interface AppUserRepository extends JpaRepository<AppUser, UUID> {

    /** Matches the case-insensitive unique index on {@code lower(email)}. */
    @Query("select u from AppUser u where lower(u.email) = lower(:email)")
    Optional<AppUser> findByEmail(String email);

    /** A user only if they belong to the given organisation (ADR-0005). */
    Optional<AppUser> findByIdAndOrganisationId(UUID id, UUID organisationId);

    List<AppUser> findByOrganisationIdOrderByNameAscEmailAsc(UUID organisationId);

    /** The users with the ids, only those in the organisation (ADR-0005). */
    List<AppUser> findByOrganisationIdAndIdIn(UUID organisationId, Collection<UUID> ids);

    /** Whether the organisation has at least one active user with the given role. */
    @Query("select count(u) > 0 from AppUser u join u.roles r"
            + " where u.organisationId = :organisationId and u.active = true and r = :role")
    boolean existsActiveWithRole(UUID organisationId, Role role);

    /**
     * Whether the organisation has another user than the given one who can act as an
     * administrator: active, with {@code ADMIN}, and with their own password. A user with a
     * temporary password has no roles until they have chosen one (US-AU-03).
     */
    @Query("select count(u) > 0 from AppUser u join u.roles r"
            + " where u.organisationId = :organisationId and u.id <> :userId and u.active = true"
            + " and u.mustChangePassword = false and r = dk.harvestadmin.auth.Role.ADMIN")
    boolean existsOtherAdminWhoCanAct(UUID organisationId, UUID userId);
}
