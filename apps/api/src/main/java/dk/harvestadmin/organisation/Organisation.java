package dk.harvestadmin.organisation;

import dk.harvestadmin.common.InvalidValueException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

/**
 * A farm (ADR-0005). Every business record belongs to one, so it is the one entity that does not
 * extend {@code OrganisationOwnedEntity}. It is created by the admin bootstrap and never through the
 * API.
 *
 * <p>The organic certification number is stored once here and shown on the harvest plan, the
 * harvest record and the monthly statement (US-MD-05).
 */
@Entity
@Table(name = "organisation")
class Organisation {

    static final int MAX_CERT_NUMBER_LENGTH = 50;

    @Id
    private UUID id;

    @Column(nullable = false, updatable = false)
    private String name;

    @Column(name = "organic_cert_number")
    private String organicCertNumber;

    protected Organisation() {
        // For JPA.
    }

    /** Only for tests: organisations are created by the admin bootstrap. */
    Organisation(UUID id, String name) {
        this.id = id;
        this.name = name;
    }

    /**
     * Replaces the certification number. It is stored without surrounding spaces, and a blank
     * number removes it, so the documents show no number rather than an empty one. The format is
     * not checked, because it is the certifying authority's and not ours.
     */
    void changeOrganicCertNumber(String number) {
        String stripped = number == null ? "" : number.strip();
        if (stripped.length() > MAX_CERT_NUMBER_LENGTH) {
            throw new InvalidValueException(
                    "The organic certification number can be at most " + MAX_CERT_NUMBER_LENGTH + " characters");
        }
        organicCertNumber = stripped.isEmpty() ? null : stripped;
    }

    UUID getId() {
        return id;
    }

    String getName() {
        return name;
    }

    /** {@code null} when the farm has not entered one. */
    String getOrganicCertNumber() {
        return organicCertNumber;
    }
}
