package dk.harvestadmin.prices;

import dk.harvestadmin.auth.AuthenticatedUser;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Looks up the price a weighing gets: the customer's own price for the crop on the day, else the
 * default price, else none (US-PR-03, BR-03). Public, because weighing asks for prices through it
 * and never through the repositories (ADR-0009). Only the user's own organisation is searched.
 */
@Service
public class PriceLookupService {

    private final CustomerPriceRepository customerPrices;
    private final CropPriceRepository cropPrices;

    PriceLookupService(CustomerPriceRepository customerPrices, CropPriceRepository cropPrices) {
        this.customerPrices = customerPrices;
        this.cropPrices = cropPrices;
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
}
