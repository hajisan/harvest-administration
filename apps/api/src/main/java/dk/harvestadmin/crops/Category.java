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
 * A group of crops, such as cabbages or herbs. The harvest plan and the field walk are sorted by
 * category. Categories are renamed, never deleted, so old weighings keep their grouping.
 */
@Entity
@Table(name = "category")
public class Category {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "organisation_id", nullable = false)
    private UUID organisationId;

    @Column(nullable = false)
    private String name;

    protected Category() {
        // For JPA.
    }

    Category(UUID organisationId, String name) {
        this.organisationId = Objects.requireNonNull(organisationId);
        rename(name);
    }

    void rename(String newName) {
        name = validName(newName);
    }

    static String validName(String name) {
        return MasterDataName.valid(name, "A category");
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
