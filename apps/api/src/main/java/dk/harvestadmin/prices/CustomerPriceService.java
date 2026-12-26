package dk.harvestadmin.prices;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.crops.CropService;
import dk.harvestadmin.customers.CustomerService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A customer's own prices per kg, exceptions to the default price (US-PR-03). Gardeners and
 * administrators read them on the price list. Kitchens do not: a kitchen sees its own prices on the
 * order page and never another customer's (US-PR-02). Only {@code ADMIN} creates, changes and
 * deletes them (US-AU-04). Every method only sees the user's own organisation (ADR-0005).
 */
@Service
public class CustomerPriceService {

    static final String OVERLAP = "The customer already has a price for the crop in this period";

    /** The exclusion constraint in V18__customer_price.sql. */
    private static final String NO_OVERLAP_CONSTRAINT = "customer_price_no_overlap";

    private final CustomerPriceRepository prices;
    private final CropService crops;
    private final CustomerService customers;
    private final ApplicationEventPublisher events;

    CustomerPriceService(
            CustomerPriceRepository prices,
            CropService crops,
            CustomerService customers,
            ApplicationEventPublisher events) {
        this.prices = prices;
        this.crops = crops;
        this.customers = customers;
        this.events = events;
    }

    /** Every customer price in the organisation, the oldest first per crop and customer. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public List<CustomerPrice> list(AuthenticatedUser user) {
        return prices.findAllInOrganisation(user.organisationId());
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public CustomerPrice get(AuthenticatedUser user, UUID id) {
        return find(user, id);
    }

    /**
     * Gives the customer its own price from Monday of the ISO week. Without a last week it is valid
     * until the customer's next price for the crop starts. With one, it ends on Sunday of that week,
     * and the default price applies again after it. The customer's price valid on that Monday ends
     * the day before, as for default prices (US-PR-01 AC2). The customer's weighings missing a price
     * on the days the new price covers get it in the same transaction, through
     * {@link CustomerPriceCreated} (BR-04).
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public CustomerPrice create(AuthenticatedUser admin, NewCustomerPrice price) {
        if (!crops.isInOrganisation(admin, price.cropId())) {
            throw new NotFoundException("Crop");
        }
        customers.requireChoosable(admin, price.customerId());
        LocalDate firstDay = PricePeriod.firstDayOfWeek(price.fromYear(), price.fromWeek());
        LocalDate ownLastDay = ownLastDay(price);
        PriceChain<CustomerPrice> chain = new PriceChain<>(
                prices.findByCropAndCustomer(admin.organisationId(), price.cropId(), price.customerId()));
        CustomerPrice created = new CustomerPrice(
                admin.organisationId(),
                price.cropId(),
                price.customerId(),
                firstDay,
                ownLastDay != null ? ownLastDay : chain.lastDayOfNewPrice(firstDay).orElse(null),
                price.pricePerKg());
        // Flushed one at a time: Hibernate inserts before it updates, and the new price would
        // overlap the old one until the old one is ended.
        chain.endedBy(firstDay).ifPresent(previous -> {
            previous.endOn(firstDay.minusDays(1));
            saveAndFlush(previous);
        });
        CustomerPrice saved = saveAndFlush(created);
        events.publishEvent(new CustomerPriceCreated(
                admin,
                saved.getCropId(),
                saved.getCustomerId(),
                saved.getValidFrom(),
                saved.getValidTo(),
                saved.getPricePerKg()));
        return saved;
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public CustomerPrice changePrice(AuthenticatedUser admin, UUID id, BigDecimal pricePerKg) {
        CustomerPrice price = find(admin, id);
        price.changePrice(pricePerKg);
        return price;
    }

    /**
     * Deletes the customer price. The customer's price before it, if it ended the day before, takes
     * over its period. Where no customer price is left, the customer gets the default price.
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public void delete(AuthenticatedUser admin, UUID id) {
        CustomerPrice price = find(admin, id);
        Optional<CustomerPrice> previous = new PriceChain<>(prices.findByCropAndCustomer(
                        admin.organisationId(), price.getCropId(), price.getCustomerId()))
                .before(price);
        // Deleted first: Hibernate updates before it deletes, and the longer period would overlap.
        prices.delete(price);
        prices.flush();
        previous.ifPresent(earlier -> {
            earlier.endOn(price.getValidTo());
            saveAndFlush(earlier);
        });
    }

    /** Sunday of the last week, or {@code null} without one. The week comes as a pair or not at all. */
    private static LocalDate ownLastDay(NewCustomerPrice price) {
        if ((price.toYear() == null) != (price.toWeek() == null)) {
            throw new InvalidValueException("The last week needs both a year and a week");
        }
        if (price.toYear() == null) {
            return null;
        }
        return PricePeriod.lastDayOfWeek(price.toYear(), price.toWeek());
    }

    private CustomerPrice find(AuthenticatedUser user, UUID id) {
        return prices.findByIdAndOrganisationId(id, user.organisationId())
                .orElseThrow(() -> new NotFoundException("Customer price"));
    }

    /** Saves now, so an overlap is reported as a conflict here and not when the transaction ends. */
    private CustomerPrice saveAndFlush(CustomerPrice price) {
        try {
            return prices.saveAndFlush(price);
        } catch (DataIntegrityViolationException e) {
            if (String.valueOf(e.getMostSpecificCause().getMessage()).contains(NO_OVERLAP_CONSTRAINT)) {
                throw new ConflictException(OVERLAP);
            }
            throw e;
        }
    }

    /**
     * A new customer price as the administrator enters it.
     *
     * @param toYear ISO year of the last week, or {@code null} when the price has no own end
     * @param toWeek the last ISO week, or {@code null} when the price has no own end
     */
    public record NewCustomerPrice(
            UUID cropId,
            UUID customerId,
            int fromYear,
            int fromWeek,
            Integer toYear,
            Integer toWeek,
            BigDecimal pricePerKg) {}
}
