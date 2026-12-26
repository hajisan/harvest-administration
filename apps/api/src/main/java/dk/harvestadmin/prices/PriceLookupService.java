package dk.harvestadmin.prices;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.users.KitchenCustomerService;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Looks up the price a weighing gets: the customer's own price for the crop on the day, else the
 * default price, else none (US-PR-03, BR-03), and the prices a kitchen orders at (US-PR-02). Public,
 * because weighing and orders ask for prices through it and never through the repositories
 * (ADR-0009). Only the user's own organisation is searched.
 */
@Service
public class PriceLookupService {

    private final CustomerPriceRepository customerPrices;
    private final CropPriceRepository cropPrices;
    private final KitchenCustomerService kitchens;

    PriceLookupService(
            CustomerPriceRepository customerPrices, CropPriceRepository cropPrices, KitchenCustomerService kitchens) {
        this.customerPrices = customerPrices;
        this.cropPrices = cropPrices;
        this.kitchens = kitchens;
    }

    /** The price valid for the crop and the customer on the day, or empty if there is none. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public Optional<ValidPrice> priceFor(AuthenticatedUser user, UUID cropId, UUID customerId, LocalDate day) {
        UUID organisationId = user.organisationId();
        return ValidPrice.choose(
                customerPrices.findValidOn(organisationId, cropId, customerId, day).map(PricePeriod::getPricePerKg),
                cropPrices.findValidOn(organisationId, cropId, day).map(PricePeriod::getPricePerKg));
    }

    /**
     * The kitchen's own price per kg for the crops on each day from the first to the last day: its
     * customer's own price, else the default price, else none (US-PR-02). The customer is the one
     * the kitchen user is linked to and is never taken from the caller, so a kitchen never sees
     * another customer's price, which it may not read at all (US-PR-03).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('KITCHEN')")
    public CustomerDayPrices kitchenPrices(
            AuthenticatedUser kitchen, Collection<UUID> cropIds, LocalDate firstDay, LocalDate lastDay) {
        if (cropIds.isEmpty()) {
            return new CustomerDayPrices(List.of(), List.of());
        }
        UUID customerId = kitchens.customerOf(kitchen);
        UUID organisationId = kitchen.organisationId();
        return new CustomerDayPrices(
                customerPrices.findOverlapping(organisationId, customerId, cropIds, firstDay, lastDay),
                cropPrices.findOverlapping(organisationId, cropIds, firstDay, lastDay));
    }
}
