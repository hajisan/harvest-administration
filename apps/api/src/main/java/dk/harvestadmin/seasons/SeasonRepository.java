package dk.harvestadmin.seasons;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface SeasonRepository extends JpaRepository<Season, UUID> {

    /** A season only if it belongs to the given organisation (ADR-0005). */
    Optional<Season> findByIdAndOrganisationId(UUID id, UUID organisationId);

    /** In the order they start in the year, so the list reads like a calendar. */
    @Query("""
            select s from Season s
            where s.organisationId = :organisationId
            order by s.fromWeek, lower(s.name)
            """)
    List<Season> findAllInOrganisation(UUID organisationId);

    /** Matches the unique index on {@code (organisation_id, lower(name))}. */
    @Query("select s from Season s where s.organisationId = :organisationId and lower(s.name) = lower(:name)")
    Optional<Season> findByName(UUID organisationId, String name);
}
