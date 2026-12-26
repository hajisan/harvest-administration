package dk.harvestadmin.users;

import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.AppUserRepository;
import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.customers.CustomerService;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The customer a {@code KITCHEN} user orders for (US-MD-02 AC4, US-BE-01 AC5). The link is read
 * from the database on every call and not from the session, so an administrator who links,
 * unlinks or archives the customer takes effect at once.
 */
@Service
public class KitchenCustomerService {

    static final String NOT_LINKED = "The kitchen user is not linked to a customer that can order";

    private final AppUserRepository users;
    private final CustomerService customers;

    KitchenCustomerService(AppUserRepository users, CustomerService customers) {
        this.users = users;
        this.customers = customers;
    }

    /**
     * The kitchen's customer. A kitchen user without a customer, or with an archived one, may not
     * order or see orders (403, US-BE-01 AC7 and AC15). Their earlier orders are kept.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('KITCHEN')")
    public UUID customerOf(AuthenticatedUser kitchen) {
        UUID customerId = users.findByIdAndOrganisationId(kitchen.id(), kitchen.organisationId())
                .map(AppUser::getCustomerId)
                .orElse(null);
        if (customerId == null || !customers.isChoosable(kitchen, customerId)) {
            throw new AccessDeniedException(NOT_LINKED);
        }
        return customerId;
    }
}
