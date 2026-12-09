package dk.harvestadmin.containers;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.Objects;
import java.util.UUID;

/**
 * Something produce is weighed in, with its own empty weight (tare). Containers are also the only
 * unit of quantity in the harvest plan and orders (docs/design/data-model.md, D5).
 *
 * <p>Changing the tare does not change old weighings: a weighing stores the tare it was weighed with.
 */
@Entity
@Table(name = "container")
public class Container {

    static final int MAX_NAME_LENGTH = 40;

    /** Heavier than any crate the garden uses, so a typo such as an extra zero is caught. */
    static final int MAX_TARE_GRAMS = 50_000;

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "organisation_id", nullable = false)
    private UUID organisationId;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    @Enumerated(EnumType.STRING)
    private ContainerIcon icon;

    @Column(name = "tare_grams", nullable = false)
    private int tareGrams;

    @Column(nullable = false)
    private boolean active = true;

    protected Container() {
        // For JPA.
    }

    Container(UUID organisationId, String name, ContainerIcon icon, int tareGrams) {
        this.organisationId = Objects.requireNonNull(organisationId);
        change(name, icon, tareGrams);
    }

    /** Replaces name, icon and tare. The name is stored without surrounding spaces. */
    void change(String newName, ContainerIcon newIcon, int newTareGrams) {
        name = validName(newName);
        icon = Objects.requireNonNull(newIcon, "A container needs an icon");
        tareGrams = validTare(newTareGrams);
    }

    /** The name as it is stored, or an exception if it is missing or too long. */
    static String validName(String name) {
        String stripped = name == null ? "" : name.strip();
        if (stripped.isEmpty() || stripped.length() > MAX_NAME_LENGTH) {
            throw new IllegalArgumentException("A container needs a name of 1 to " + MAX_NAME_LENGTH + " characters");
        }
        return stripped;
    }

    private static int validTare(int tareGrams) {
        if (tareGrams <= 0 || tareGrams > MAX_TARE_GRAMS) {
            throw new IllegalArgumentException("The tare must be between 1 and " + MAX_TARE_GRAMS + " grams");
        }
        return tareGrams;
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

    public ContainerIcon getIcon() {
        return icon;
    }

    public int getTareGrams() {
        return tareGrams;
    }

    public boolean isActive() {
        return active;
    }
}
