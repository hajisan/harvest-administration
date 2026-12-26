package dk.harvestadmin.crops;

import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;

/**
 * A group of crops, such as cabbages or herbs. The harvest plan and the field walk are sorted by
 * category. Categories are renamed, never deleted, so old weighings keep their grouping.
 */
@Entity
@Table(name = "category")
public class Category extends OrganisationOwnedEntity {

    @Column(nullable = false)
    private String name;

    protected Category() {
        // For JPA.
    }

    Category(UUID organisationId, String name) {
        super(organisationId);
        rename(name);
    }

    void rename(String newName) {
        name = validName(newName);
    }

    static String validName(String name) {
        return MasterDataName.valid(name, "A category");
    }

    public String getName() {
        return name;
    }
}
