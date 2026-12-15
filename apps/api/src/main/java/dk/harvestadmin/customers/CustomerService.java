package dk.harvestadmin.customers;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.NotFoundException;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Customers as master data (US-MD-02). Every role reads them, because the harvest plan, orders,
 * weighing and prices use them. Only {@code ADMIN} creates, changes and archives them (US-AU-04).
 * Every method only sees the user's own organisation (ADR-0005).
 *
 * <p>Public, because other features check customers through this service and never through the
 * repository (ADR-0009).
 */
@Service
public class CustomerService {

    private static final String NAME_TAKEN = "A customer with this name already exists";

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
                .orElseGet(() -> new ImportedCustomer(create(admin, name, true).getId(), true));
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Customer create(AuthenticatedUser admin, String name, boolean invoiced) {
        Customer customer = new Customer(admin.organisationId(), name, invoiced);
        rejectTakenName(admin, customer.getName(), null);
        return saveAndFlush(customer);
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Customer change(AuthenticatedUser admin, UUID id, String name, boolean invoiced) {
        Customer customer = find(admin, id);
        // Checked before the change: the lookup would otherwise flush the changed name first.
        rejectTakenName(admin, Customer.validName(name), id);
        customer.change(name, invoiced);
        return saveAndFlush(customer);
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Customer archive(AuthenticatedUser admin, UUID id) {
        Customer customer = find(admin, id);
        customer.archive();
        return customer;
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Customer restore(AuthenticatedUser admin, UUID id) {
        Customer customer = find(admin, id);
        customer.restore();
        return customer;
    }

    private Customer find(AuthenticatedUser user, UUID id) {
        return customers
                .findByIdAndOrganisationId(id, user.organisationId())
                .orElseThrow(() -> new NotFoundException("Customer"));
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
            // Two administrators saved the same name at the same moment: the unique index decides.
            throw new ConflictException(NAME_TAKEN);
        }
    }
}
