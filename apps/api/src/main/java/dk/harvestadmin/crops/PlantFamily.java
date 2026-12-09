package dk.harvestadmin.crops;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.Objects;
import java.util.UUID;

/**
 * The botanical family of a crop, such as Brassicaceae. Used for filtering and, later, crop
 * rotation (ADR-0005). Plant families are renamed, never deleted.
 */
@Entity
@Table(name = "plant_family")
public class PlantFamily {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "organisation_id", nullable = false)
    private UUID organisationId;

    @Column(nullable = false)
    private String name;

    protected PlantFamily() {
        // For JPA.
    }

    PlantFamily(UUID organisationId, String name) {
        this.organisationId = Objects.requireNonNull(organisationId);
        rename(name);
    }

    void rename(String newName) {
        name = validName(newName);
    }

    static String validName(String name) {
        return MasterDataName.valid(name, "A plant family");
    }

    public UUID getId() {
        return id;
    }

    public UUID getOrganisationId() {
        return organisationId;
    }

    public String getName() {
        return name;
    }
}
