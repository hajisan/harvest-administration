package dk.harvestadmin.crops;

import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;

/**
 * The botanical family of a crop, such as Brassicaceae. Used for filtering and, later, crop
 * rotation (ADR-0005). Plant families are renamed, never deleted.
 */
@Entity
@Table(name = "plant_family")
public class PlantFamily extends OrganisationOwnedEntity {

    @Column(nullable = false)
    private String name;

    protected PlantFamily() {
        // For JPA.
    }

    PlantFamily(UUID organisationId, String name) {
        super(organisationId);
        rename(name);
    }

    void rename(String newName) {
        name = validName(newName);
    }

    static String validName(String name) {
        return MasterDataName.valid(name, "A plant family");
    }

    public String getName() {
        return name;
    }
}
