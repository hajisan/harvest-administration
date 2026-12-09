package dk.harvestadmin.crops;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface PlantFamilyRepository extends JpaRepository<PlantFamily, UUID> {

    /** A plant family only if it belongs to the given organisation (ADR-0005). */
    Optional<PlantFamily> findByIdAndOrganisationId(UUID id, UUID organisationId);

    @Query("select f from PlantFamily f where f.organisationId = :organisationId order by lower(f.name)")
    List<PlantFamily> findAllInOrganisation(UUID organisationId);

    /** Matches the unique index on {@code (organisation_id, lower(name))}. */
    @Query("select f from PlantFamily f where f.organisationId = :organisationId and lower(f.name) = lower(:name)")
    Optional<PlantFamily> findByName(UUID organisationId, String name);
}
