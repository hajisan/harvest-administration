package dk.harvestadmin.crops;

import dk.harvestadmin.common.InvalidValueException;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import java.util.HashSet;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * A vegetable, herb, flower or fruit the organisation grows (US-MD-01). The harvest plan, orders,
 * weighing and prices all use the same crops.
 *
 * <p>Name and variety together identify a crop (docs/design/data-model.md, D7). A crop is never
 * deleted: when it is no longer grown it is archived, so its weighings keep pointing at it.
 */
@Entity
@Table(name = "crop")
public class Crop {

    static final int MAX_NAME_LENGTH = 60;
    static final int MAX_VARIETY_LENGTH = 60;
    static final int FIRST_WEEK = 1;
    static final int LAST_WEEK = 53;

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "organisation_id", nullable = false)
    private UUID organisationId;

    @Column(name = "category_id", nullable = false)
    private UUID categoryId;

    @Column(name = "plant_family_id")
    private UUID plantFamilyId;

    @Column(nullable = false)
    private String name;

    private String variety;

    @Column(name = "expected_from_week")
    private Integer expectedFromWeek;

    @Column(name = "expected_to_week")
    private Integer expectedToWeek;

    @Column(nullable = false)
    private boolean archived;

    /** The containers the crop can be chosen in for the harvest plan and orders. May be empty. */
    @ElementCollection
    @CollectionTable(name = "crop_container", joinColumns = @JoinColumn(name = "crop_id"))
    @Column(name = "container_id")
    private Set<UUID> containerIds = new HashSet<>();

    protected Crop() {
        // For JPA.
    }

    Crop(UUID organisationId, CropDetails details) {
        this.organisationId = Objects.requireNonNull(organisationId);
        change(details);
    }

    /**
     * Replaces every value the administrator sets. Name and variety are stored without surrounding
     * spaces, and an empty variety is stored as none.
     */
    void change(CropDetails details) {
        name = validName(details.name());
        variety = validVariety(details.variety());
        categoryId = Objects.requireNonNull(details.categoryId(), "A crop needs a category");
        plantFamilyId = details.plantFamilyId();
        setExpectedWeeks(details.expectedFromWeek(), details.expectedToWeek());
        Set<UUID> chosen = details.containerIds() == null ? Set.of() : details.containerIds();
        if (chosen.stream().anyMatch(Objects::isNull)) {
            throw new InvalidValueException("A container id is missing");
        }
        // Changed in place, so Hibernate only writes the rows that differ.
        containerIds.retainAll(chosen);
        containerIds.addAll(chosen);
    }

    /** The crop is no longer grown: it disappears from choices but keeps its history. */
    void archive() {
        archived = true;
    }

    /** The crop is grown again. */
    void restore() {
        archived = false;
    }

    static String validName(String name) {
        String stripped = name == null ? "" : name.strip();
        if (stripped.isEmpty() || stripped.length() > MAX_NAME_LENGTH) {
            throw new InvalidValueException("A crop needs a name of 1 to " + MAX_NAME_LENGTH + " characters");
        }
        return stripped;
    }

    /** The variety as it is stored, {@code null} when there is none. */
    static String validVariety(String variety) {
        String stripped = variety == null ? "" : variety.strip();
        if (stripped.length() > MAX_VARIETY_LENGTH) {
            throw new InvalidValueException("A variety can have at most " + MAX_VARIETY_LENGTH + " characters");
        }
        return stripped.isEmpty() ? null : stripped;
    }

    /**
     * Both weeks or neither. The to-week may be lower than the from-week, because a season can
     * span the year boundary (ADR-0005).
     */
    private void setExpectedWeeks(Integer fromWeek, Integer toWeek) {
        if ((fromWeek == null) != (toWeek == null)) {
            throw new InvalidValueException("Expected weeks need both a first and a last week");
        }
        if (fromWeek != null && (isNotAWeek(fromWeek) || isNotAWeek(toWeek))) {
            throw new InvalidValueException("Weeks are between " + FIRST_WEEK + " and " + LAST_WEEK);
        }
        expectedFromWeek = fromWeek;
        expectedToWeek = toWeek;
    }

    private static boolean isNotAWeek(int week) {
        return week < FIRST_WEEK || week > LAST_WEEK;
    }

    public UUID getId() {
        return id;
    }

    public UUID getOrganisationId() {
        return organisationId;
    }

    public UUID getCategoryId() {
        return categoryId;
    }

    public UUID getPlantFamilyId() {
        return plantFamilyId;
    }

    public String getName() {
        return name;
    }

    public String getVariety() {
        return variety;
    }

    public Integer getExpectedFromWeek() {
        return expectedFromWeek;
    }

    public Integer getExpectedToWeek() {
        return expectedToWeek;
    }

    public boolean isArchived() {
        return archived;
    }

    public Set<UUID> getContainerIds() {
        return Set.copyOf(containerIds);
    }
}
