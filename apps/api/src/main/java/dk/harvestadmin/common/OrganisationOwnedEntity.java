package dk.harvestadmin.common;

import jakarta.persistence.Column;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.MappedSuperclass;
import java.util.Objects;
import java.util.UUID;

/**
 * An entity that belongs to one organisation (ADR-0005). Every such table has the same generated id
 * and {@code organisation_id} column, so they are mapped once here (ADR-0009).
 *
 * <p>The organisation is set when the entity is created and never changes: a record cannot move to
 * another organisation, so the column is left out of updates.
 */
@MappedSuperclass
public abstract class OrganisationOwnedEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "organisation_id", nullable = false, updatable = false)
    private UUID organisationId;

    protected OrganisationOwnedEntity() {
        // For JPA.
    }

    protected OrganisationOwnedEntity(UUID organisationId) {
        this.organisationId = Objects.requireNonNull(organisationId);
    }

    public UUID getId() {
        return id;
    }

    public UUID getOrganisationId() {
        return organisationId;
    }
}
