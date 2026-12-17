package dk.harvestadmin.customers;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.NotFoundException;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Customers as master data (US-MD-02). Every role reads them, because the harvest plan, orders,
 * weighing and prices use them. Only {@code ADMIN} creates, changes and archives them (US-AU-04).
 * Every method only sees the user's own organisation (ADR-0005).
 *
 * <p>Each active customer has its own tag colour from a palette of eight, so an organisation has at
 * most eight active customers (US-MD-07, BR-14). Archived customers keep their colour but do not
 * occupy it. The unique index on active customers' colours enforces the same in the database.
 *
 * <p>Public, because other features check customers through this service and never through the
 * repository (ADR-0009).
 */
@Service
public class CustomerService {

    /** The API's texts for the three conflicts, which the web app tells apart. */
    static final String NAME_TAKEN = "A customer with this name already exists";

    static final String COLOUR_TAKEN = "Another active customer has this tag colour";
    static final String TOO_MANY_ACTIVE =
            "The organisation already has eight active customers. Archive one first";

    /** The partial unique index from V17, named when two administrators take a colour at once. */
    private static final String COLOUR_INDEX = "customer_organisation_tag_colour_key";

    private final CustomerRepository customers;

    CustomerService(CustomerRepository customers) {
        this.customers = customers;
    }

    /** The customers that can be chosen, or all of them including archived ones. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public List<Customer> list(AuthenticatedUser user, boolean includeArchived) {
        return customers.findAllInOrganisation(user.organisationId(), includeArchived);
    }

    /**
     * Every customer in the organisation, archived ones included, as records, so another feature
     * can show their names and whether they are invoiced without the entity (ADR-0009), e.g. the
     * overview (US-OV-01).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public List<CustomerResponse> listAll(AuthenticatedUser user) {
        return customers.findAllInOrganisation(user.organisationId(), true).stream()
                .map(CustomerResponse::from)
                .toList();
    }

    /**
     * Rejects a customer that cannot be chosen: one from another organisation or one that does not
     * exist is not found, and an archived one is a conflict, because it has disappeared from choices.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public void requireChoosable(AuthenticatedUser user, UUID id) {
        if (find(user, id).isArchived()) {
            throw new ConflictException("The customer is archived");
        }
    }

    /**
     * Whether the customer is in the user's organisation and not archived, e.g. the customer a
     * kitchen orders for (US-BE-01 AC15).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public boolean isChoosable(AuthenticatedUser user, UUID id) {
        return customers.findByIdAndOrganisationId(id, user.organisationId())
                .filter(customer -> !customer.isArchived())
                .isPresent();
    }

    /**
     * The customer with the id in the user's organisation, archived or not, as a record, so another
     * feature can use its name and whether it is invoiced (ADR-0009), e.g. the monthly statement
     * (US-MO-01). One from another organisation is not found.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public CustomerResponse get(AuthenticatedUser user, UUID id) {
        return CustomerResponse.from(find(user, id));
    }

    /** Whether the customer exists in the user's organisation. Archived customers count. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public boolean isInOrganisation(AuthenticatedUser user, UUID id) {
        return customers.findByIdAndOrganisationId(id, user.organisationId()).isPresent();
    }

    /**
     * The customer with the name, regardless of letter case and also if archived, or a new invoiced
     * customer with it. The spreadsheet import (US-IM-01) uses it, so the restaurants the farm has
     * already created are reused, and a second import creates no duplicates (AC5).
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public ImportedCustomer findOrCreate(AuthenticatedUser admin, String name) {
        return customers.findByName(admin.organisationId(), Customer.validName(name))
                .map(existing -> new ImportedCustomer(existing.getId(), false))
                .orElseGet(() -> new ImportedCustomer(create(admin, name, true, null, null).getId(), true));
    }

    /**
     * A new active customer. Without a colour it gets the first free one in palette order (AC2). A
     * ninth active customer is rejected, because there is no colour left for it (AC4).
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Customer create(
            AuthenticatedUser admin, String name, boolean invoiced, Boolean deliveryFeeApplies, TagColour tagColour) {
        String validName = Customer.validName(name);
        rejectTakenName(admin, validName, null);
        Set<TagColour> taken = coloursOfActiveCustomers(admin, null);
        TagColour colour = tagColour == null ? firstFree(taken) : free(tagColour, taken);
        Customer customer = new Customer(admin.organisationId(), validName, invoiced, colour);
        customer.changeDeliveryFeeApplies(Boolean.TRUE.equals(deliveryFeeApplies));
        return saveAndFlush(customer);
    }

    /**
     * Changes name, invoicing and, when given, the delivery fee switch and the tag colour. Without
     * them the customer keeps its own. An archived customer occupies no colour, so any colour can be stored for it.
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Customer change(
            AuthenticatedUser admin,
            UUID id,
            String name,
            boolean invoiced,
            Boolean deliveryFeeApplies,
            TagColour tagColour) {
        Customer customer = find(admin, id);
        // Checked before the change: the lookups would otherwise flush the changed customer first.
        rejectTakenName(admin, Customer.validName(name), id);
        if (tagColour != null && !customer.isArchived()) {
            free(tagColour, coloursOfActiveCustomers(admin, id));
        }
        customer.change(name, invoiced);
        if (deliveryFeeApplies != null) {
            customer.changeDeliveryFeeApplies(deliveryFeeApplies);
        }
        if (tagColour != null) {
            customer.changeTagColour(tagColour);
        }
        return saveAndFlush(customer);
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Customer archive(AuthenticatedUser admin, UUID id) {
        Customer customer = find(admin, id);
        customer.archive();
        return customer;
    }

    /**
     * Makes an archived customer active again. It keeps its colour when no active customer has
     * taken it meanwhile, else it gets the first free one, and with eight active customers it is
     * rejected.
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Customer restore(AuthenticatedUser admin, UUID id) {
        Customer customer = find(admin, id);
        if (!customer.isArchived()) {
            return customer;
        }
        Set<TagColour> taken = coloursOfActiveCustomers(admin, id);
        if (taken.contains(customer.getTagColour())) {
            customer.changeTagColour(firstFree(taken));
        }
        customer.restore();
        return saveAndFlush(customer);
    }

    private Customer find(AuthenticatedUser user, UUID id) {
        return customers
                .findByIdAndOrganisationId(id, user.organisationId())
                .orElseThrow(() -> new NotFoundException("Customer"));
    }

    /** The colours the organisation's active customers occupy, apart from the given customer's. */
    private Set<TagColour> coloursOfActiveCustomers(AuthenticatedUser admin, UUID exceptId) {
        return customers.findAllInOrganisation(admin.organisationId(), false).stream()
                .filter(customer -> !customer.getId().equals(exceptId))
                .map(Customer::getTagColour)
                .collect(Collectors.toSet());
    }

    private static TagColour firstFree(Set<TagColour> taken) {
        return TagColour.firstFree(taken).orElseThrow(() -> new ConflictException(TOO_MANY_ACTIVE));
    }

    /** The colour, if another active customer does not have it. All eight taken means too many. */
    private static TagColour free(TagColour colour, Set<TagColour> taken) {
        if (taken.size() >= TagColour.values().length) {
            throw new ConflictException(TOO_MANY_ACTIVE);
        }
        if (taken.contains(colour)) {
            throw new ConflictException(COLOUR_TAKEN);
        }
        return colour;
    }

    private void rejectTakenName(AuthenticatedUser admin, String name, UUID allowedId) {
        customers
                .findByName(admin.organisationId(), name)
                .filter(existing -> !existing.getId().equals(allowedId))
                .ifPresent(existing -> {
                    throw new ConflictException(NAME_TAKEN);
                });
    }

    private Customer saveAndFlush(Customer customer) {
        try {
            return customers.saveAndFlush(customer);
        } catch (DataIntegrityViolationException e) {
            // Two administrators saved the same name or colour at the same moment: the unique
            // indexes decide, and the index's name tells which one.
            String cause = String.valueOf(e.getMostSpecificCause().getMessage());
            throw new ConflictException(cause.contains(COLOUR_INDEX) ? COLOUR_TAKEN : NAME_TAKEN);
        }
    }
}
