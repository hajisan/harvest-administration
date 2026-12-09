package dk.harvestadmin.containers;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface ContainerRepository extends JpaRepository<Container, UUID> {

    /** A container only if it belongs to the given organisation (ADR-0005). */
    Optional<Container> findByIdAndOrganisationId(UUID id, UUID organisationId);

    @Query("select c from Container c where c.organisationId = :organisationId order by lower(c.name)")
    List<Container> findAllInOrganisation(UUID organisationId);

    /** Matches the unique index on {@code (organisation_id, lower(name))}. */
    @Query("select c from Container c where c.organisationId = :organisationId and lower(c.name) = lower(:name)")
    Optional<Container> findByName(UUID organisationId, String name);
}
