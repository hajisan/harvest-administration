package dk.harvestadmin.prices;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface CustomerPriceRepository extends JpaRepository<CustomerPrice, UUID> {

    /** A customer price only if it belongs to the given organisation (ADR-0005). */
    Optional<CustomerPrice> findByIdAndOrganisationId(UUID id, UUID organisationId);

    /** Every customer price in the organisation, the oldest first per crop and customer. */
    @Query("""
            select p from CustomerPrice p
            where p.organisationId = :organisationId
            order by p.cropId, p.customerId, p.validFrom
            """)
    List<CustomerPrice> findAllInOrganisation(UUID organisationId);

    @Query("""
            select p from CustomerPrice p
            where p.organisationId = :organisationId and p.cropId = :cropId and p.customerId = :customerId
            order by p.validFrom
            """)
    List<CustomerPrice> findByCropAndCustomer(UUID organisationId, UUID cropId, UUID customerId);

    /** The customer's price valid on the day. At most one, because the periods cannot overlap. */
    @Query("""
            select p from CustomerPrice p
            where p.organisationId = :organisationId and p.cropId = :cropId and p.customerId = :customerId
              and p.validFrom <= :day and (p.validTo is null or p.validTo >= :day)
            """)
    Optional<CustomerPrice> findValidOn(UUID organisationId, UUID cropId, UUID customerId, LocalDate day);

    /** The customer's prices for the crops that are valid on at least one day from the first to the last day. */
    @Query("""
            select p from CustomerPrice p
            where p.organisationId = :organisationId and p.customerId = :customerId and p.cropId in :cropIds
              and p.validFrom <= :lastDay and (p.validTo is null or p.validTo >= :firstDay)
            """)
    List<CustomerPrice> findOverlapping(
            UUID organisationId, UUID customerId, Collection<UUID> cropIds, LocalDate firstDay, LocalDate lastDay);
}
