package dk.harvestadmin.customers;

import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;

/**
 * Someone the garden delivers to, e.g. a restaurant or the farm shop (US-MD-02). Harvest is
 * weighed per customer, and only invoiced customers get a monthly statement.
 *
 * <p>A customer is never deleted: when the garden stops delivering to it, it is archived, so its
 * weighings, prices and statements keep pointing at it.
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
    private boolean archived;

    protected Customer() {
        // For JPA.
    }

    Customer(UUID organisationId, String name, boolean invoiced) {
        super(organisationId);
        change(name, invoiced);
    }

    /** Replaces name and invoicing. The name is stored without surrounding spaces. */
    void change(String newName, boolean newInvoiced) {
        name = validName(newName);
        invoiced = newInvoiced;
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

    public boolean isArchived() {
        return archived;
    }
}
