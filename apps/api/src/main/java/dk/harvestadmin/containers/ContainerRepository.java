package dk.harvestadmin.containers;

import java.util.Collection;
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

    /** How many of the given containers belong to the organisation, so others can be rejected. */
    @Query("select count(c) from Container c where c.organisationId = :organisationId and c.id in :ids")
    long countInOrganisation(UUID organisationId, Collection<UUID> ids);

    /** Whether any container in the organisation counts as a fraction of the given one (D9). */
    @Query("""
            select count(c) > 0 from Container c
            where c.organisationId = :organisationId and c.countsAsContainerId = :containerId
            """)
    boolean isCountedAsByAnother(UUID organisationId, UUID containerId);
}
