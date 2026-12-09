package dk.harvestadmin.crops;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface CategoryRepository extends JpaRepository<Category, UUID> {

    /** A category only if it belongs to the given organisation (ADR-0005). */
    Optional<Category> findByIdAndOrganisationId(UUID id, UUID organisationId);

    @Query("select c from Category c where c.organisationId = :organisationId order by lower(c.name)")
    List<Category> findAllInOrganisation(UUID organisationId);

    /** Matches the unique index on {@code (organisation_id, lower(name))}. */
    @Query("select c from Category c where c.organisationId = :organisationId and lower(c.name) = lower(:name)")
    Optional<Category> findByName(UUID organisationId, String name);
}
