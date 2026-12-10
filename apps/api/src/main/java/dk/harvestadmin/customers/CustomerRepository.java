package dk.harvestadmin.customers;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface CustomerRepository extends JpaRepository<Customer, UUID> {

    /** A customer only if it belongs to the given organisation (ADR-0005). */
    Optional<Customer> findByIdAndOrganisationId(UUID id, UUID organisationId);

    @Query("""
            select c from Customer c
            where c.organisationId = :organisationId and (:includeArchived = true or c.archived = false)
            order by lower(c.name)
            """)
    List<Customer> findAllInOrganisation(UUID organisationId, boolean includeArchived);

    /** Matches the unique index on {@code (organisation_id, lower(name))}. */
    @Query("select c from Customer c where c.organisationId = :organisationId and lower(c.name) = lower(:name)")
    Optional<Customer> findByName(UUID organisationId, String name);
}
