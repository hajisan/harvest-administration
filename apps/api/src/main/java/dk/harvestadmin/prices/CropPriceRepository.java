package dk.harvestadmin.prices;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface CropPriceRepository extends JpaRepository<CropPrice, UUID> {

    /** A price only if it belongs to the given organisation (ADR-0005). */
    Optional<CropPrice> findByIdAndOrganisationId(UUID id, UUID organisationId);

    /** Every default price in the organisation, the oldest first per crop. */
    @Query("""
            select p from CropPrice p
            where p.organisationId = :organisationId
            order by p.cropId, p.validFrom
            """)
    List<CropPrice> findAllInOrganisation(UUID organisationId);

    @Query("""
            select p from CropPrice p
            where p.organisationId = :organisationId and p.cropId = :cropId
            order by p.validFrom
            """)
    List<CropPrice> findByCrop(UUID organisationId, UUID cropId);

    /** The price valid on the day. At most one, because the periods cannot overlap. */
    @Query("""
            select p from CropPrice p
            where p.organisationId = :organisationId and p.cropId = :cropId
              and p.validFrom <= :day and (p.validTo is null or p.validTo >= :day)
            """)
    Optional<CropPrice> findValidOn(UUID organisationId, UUID cropId, LocalDate day);

    /** The default prices for the crops that are valid on at least one day from the first to the last day. */
    @Query("""
            select p from CropPrice p
            where p.organisationId = :organisationId and p.cropId in :cropIds
              and p.validFrom <= :lastDay and (p.validTo is null or p.validTo >= :firstDay)
            """)
    List<CropPrice> findOverlapping(UUID organisationId, Collection<UUID> cropIds, LocalDate firstDay, LocalDate lastDay);
}
