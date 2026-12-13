package dk.harvestadmin.containers;

import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Something produce is weighed in, with its own empty weight (tare). Containers are also the only
 * unit of quantity in the harvest plan and orders (docs/design/data-model.md, D5).
 *
 * <p>Changing the tare does not change old weighings: a weighing stores the tare it was weighed with.
 *
 * <p>A container can count as a fraction of another container (D9), which converts order lines to
 * the harvest plan's container. Whether the other container exists and points at no third one
 * depends on other rows, so {@link ContainerService} checks it.
 */
@Entity
@Table(name = "container")
public class Container extends OrganisationOwnedEntity {

    static final int MAX_NAME_LENGTH = 40;

    /** Heavier than any crate the garden uses, so a typo such as an extra zero is caught. */
    static final int MAX_TARE_GRAMS = 50_000;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    @Enumerated(EnumType.STRING)
    private ContainerIcon icon;

    @Column(name = "tare_grams", nullable = false)
    private int tareGrams;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "counts_as_container_id")
    private UUID countsAsContainerId;

    @Column(name = "counts_as_numerator")
    private Integer countsAsNumerator;

    @Column(name = "counts_as_denominator")
    private Integer countsAsDenominator;

    protected Container() {
        // For JPA.
    }

    Container(UUID organisationId, String name, ContainerIcon icon, int tareGrams) {
        super(organisationId);
        change(name, icon, tareGrams);
    }

    /** Replaces name, icon and tare. The name is stored without surrounding spaces. */
    void change(String newName, ContainerIcon newIcon, int newTareGrams) {
        name = validName(newName);
        icon = Objects.requireNonNull(newIcon, "A container needs an icon");
        tareGrams = validTare(newTareGrams);
    }

    /**
     * Sets the container it counts as a fraction of, or clears it with {@code null}. A container
     * cannot count as itself.
     */
    void countAs(CountsAs countsAs) {
        if (countsAs != null && countsAs.containerId().equals(getId())) {
            throw new InvalidValueException("A container cannot count as itself");
        }
        countsAsContainerId = countsAs == null ? null : countsAs.containerId();
        countsAsNumerator = countsAs == null ? null : Math.toIntExact(countsAs.fraction().numerator());
        countsAsDenominator = countsAs == null ? null : Math.toIntExact(countsAs.fraction().denominator());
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

    /** The container it counts as a fraction of, if any. */
    public Optional<CountsAs> getCountsAs() {
        return countsAsContainerId == null
                ? Optional.empty()
                : Optional.of(new CountsAs(
                        countsAsContainerId, new Fraction(countsAsNumerator, countsAsDenominator)));
    }
}
