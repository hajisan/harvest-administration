package dk.harvestadmin.customers;

import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.util.Objects;
import java.util.UUID;

/**
 * Someone the garden delivers to, e.g. a restaurant or the farm shop (US-MD-02). Harvest is
 * weighed per customer, and only invoiced customers get a monthly statement.
 *
 * <p>A customer is never deleted: when the garden stops delivering to it, it is archived, so its
 * weighings, prices and statements keep pointing at it.
 *
 * <p>Its tag colour (US-MD-07) tells it apart everywhere in the app. An archived customer keeps its
 * colour but does not occupy it, so the service decides whether a colour is free.
 */
@Entity
@Table(name = "customer")
public class Customer extends OrganisationOwnedEntity {

    static final int MAX_NAME_LENGTH = 60;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private boolean invoiced;

    @Column(nullable = false)
    private boolean deliveryFeeApplies;

    @Column(nullable = false)
    private boolean archived;

    @Column(nullable = false)
    @Enumerated(EnumType.STRING)
    private TagColour tagColour;

    protected Customer() {
        // For JPA.
    }

    Customer(UUID organisationId, String name, boolean invoiced, TagColour tagColour) {
        super(organisationId);
        change(name, invoiced);
        changeTagColour(tagColour);
    }

    /** Replaces name and invoicing. The name is stored without surrounding spaces. */
    void change(String newName, boolean newInvoiced) {
        name = validName(newName);
        invoiced = newInvoiced;
    }

    /** Whether Vejning shows the delivery fee switch for the customer and the statement its delivery days (US-PR-07). */
    void changeDeliveryFeeApplies(boolean applies) {
        deliveryFeeApplies = applies;
    }

    void changeTagColour(TagColour newTagColour) {
        tagColour = Objects.requireNonNull(newTagColour, "A customer needs a tag colour");
    }

    /** The garden no longer delivers to the customer: it disappears from choices but keeps its history. */
    void archive() {
        archived = true;
    }

    /** The garden delivers to the customer again. */
    void restore() {
        archived = false;
    }

    /** The name as it is stored, or an exception if it is missing or too long. */
    static String validName(String name) {
        String stripped = name == null ? "" : name.strip();
        if (stripped.isEmpty() || stripped.length() > MAX_NAME_LENGTH) {
            throw new InvalidValueException("A customer needs a name of 1 to " + MAX_NAME_LENGTH + " characters");
        }
        return stripped;
    }

    public String getName() {
        return name;
    }

    public boolean isInvoiced() {
        return invoiced;
    }

    public boolean isDeliveryFeeApplies() {
        return deliveryFeeApplies;
    }

    public boolean isArchived() {
        return archived;
    }

    public TagColour getTagColour() {
        return tagColour;
    }
}
