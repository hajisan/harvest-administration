package dk.harvestadmin.crops;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface CropRepository extends JpaRepository<Crop, UUID> {

    /** A crop with its containers, only if it belongs to the given organisation (ADR-0005). */
    @Query("select c from Crop c left join fetch c.containerIds where c.id = :id and c.organisationId = :organisationId")
    Optional<Crop> findInOrganisation(UUID id, UUID organisationId);

    /** The crops with their containers, only those that belong to the given organisation (ADR-0005). */
    @Query("select c from Crop c left join fetch c.containerIds where c.id in :ids and c.organisationId = :organisationId")
    List<Crop> findAllInOrganisationById(Collection<UUID> ids, UUID organisationId);

    /** Sorted by name and variety. The containers are fetched in the same query. */
    @Query("""
            select c from Crop c left join fetch c.containerIds
            where c.organisationId = :organisationId and (:includeArchived = true or c.archived = false)
            order by lower(c.name), lower(coalesce(c.variety, ''))
            """)
    List<Crop> findAllInOrganisation(UUID organisationId, boolean includeArchived);

    /**
     * Matches the unique index on {@code (organisation_id, lower(name), lower(coalesce(variety, '')))}.
     * A crop without a variety is looked up with an empty string.
     */
    @Query("""
            select c from Crop c
            where c.organisationId = :organisationId and lower(c.name) = lower(:name)
            and lower(coalesce(c.variety, '')) = lower(:variety)
            """)
    Optional<Crop> findByNameAndVariety(UUID organisationId, String name, String variety);
}
