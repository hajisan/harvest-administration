package dk.harvestadmin.deliveryfees;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.customers.CustomerResponse;
import dk.harvestadmin.customers.CustomerService;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The delivery fee (US-PR-07): its amount from a date in the organisation's settings, and the mark
 * per customer and day that the gardener delivered. Only the administrator reads and changes the
 * amount (AC6). The gardener sets and removes the fee in Vejning for today or yesterday, the day on
 * the device, and the administrator for any day on the monthly statement. Kitchens have no access.
 * Every method only sees the user's own organisation (ADR-0005).
 *
 * <p>Public, because the monthly statement reads the delivery days through it (ADR-0009).
 */
@Service
public class DeliveryFeeService {

    /** The API's texts for the conflicts, which the web app tells apart. */
    static final String NOT_CHARGEABLE = "The customer cannot be charged a delivery fee";

    static final String NO_AMOUNT = "No delivery fee amount is valid on the day";
    static final String DAY_NOT_ALLOWED = "A gardener sets the delivery fee for today or yesterday";

    private final DeliveryFeeRateRepository rates;
    private final DeliveryFeeRepository fees;
    private final CustomerService customers;
    private final Clock clock;

    DeliveryFeeService(
            DeliveryFeeRateRepository rates, DeliveryFeeRepository fees, CustomerService customers, Clock clock) {
        this.rates = rates;
        this.fees = fees;
        this.customers = customers;
        this.clock = clock;
    }

    /** The organisation's amounts in date order. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public List<DeliveryFeeRateResponse> rates(AuthenticatedUser admin) {
        return rates.findByOrganisationIdOrderByValidFrom(admin.organisationId()).stream()
                .map(DeliveryFeeRateResponse::from)
                .toList();
    }

    /**
     * Sets the amount from a date (AC1). Deliveries from the date use it until the next rate starts,
     * also those whose fee was set before it was saved. An amount from a date that already has one
     * replaces it, which is how a mistake is corrected.
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public List<DeliveryFeeRateResponse> setRate(AuthenticatedUser admin, LocalDate validFrom, BigDecimal amount) {
        rates.findByOrganisationIdAndValidFrom(admin.organisationId(), validFrom)
                .ifPresentOrElse(
                        rate -> rate.changeAmount(amount),
                        () -> saveNew(new DeliveryFeeRate(admin.organisationId(), validFrom, amount)));
        return rates(admin);
    }

    /** The customers that have the fee set on the day, for the switches in Vejning (AC2). */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public List<DeliveryFeeResponse> setOn(AuthenticatedUser user, LocalDate day) {
        return fees.findSetBetween(user.organisationId(), day, day).stream()
                .map(DeliveryFeeResponse::from)
                .toList();
    }

    /**
     * Sets the fee for the customer and day (AC2, AC3). Setting it again changes nothing. It can be
     * set before the first weighing of the day, but only counts on a day with weighings (AC7). Only
     * a customer that is invoiced and can be charged a delivery fee gets it (AC8), and only on a day
     * with an amount.
     */
    @Transactional
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public void set(AuthenticatedUser user, UUID customerId, LocalDate day) {
        CustomerResponse customer = customers.get(user, customerId);
        requireMayChange(user, day);
        if (!chargeable(customer)) {
            throw new ConflictException(NOT_CHARGEABLE);
        }
        if (ratesOf(user).amountOn(day).isEmpty()) {
            throw new ConflictException(NO_AMOUNT);
        }
        fees.insertIfNotSet(user.organisationId(), customerId, day, user.id(), Instant.now(clock));
    }

    /** Removes the fee for the customer and day, if it is set (AC4). The row stays, marked deleted. */
    @Transactional
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public void remove(AuthenticatedUser user, UUID customerId, LocalDate day) {
        customers.get(user, customerId);
        requireMayChange(user, day);
        fees.markDeleted(user.organisationId(), customerId, day, user.id(), Instant.now(clock));
    }

    /**
     * The customer's delivery days among the given days with weighings, each with whether the fee is
     * set and the amount valid on it (AC3, AC5, AC7). A customer that cannot be charged a delivery fee
     * has none, also when fees were set before its switch was turned off (AC8).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public List<DeliveryDay> deliveryDays(
            AuthenticatedUser admin, CustomerResponse customer, Collection<LocalDate> daysWithWeighings) {
        if (!chargeable(customer) || daysWithWeighings.isEmpty()) {
            return List.of();
        }
        List<LocalDate> days = daysWithWeighings.stream().sorted().distinct().toList();
        Set<LocalDate> setDays =
                fees.findSetBetween(admin.organisationId(), days.getFirst(), days.getLast()).stream()
                        .filter(fee -> fee.getCustomerId().equals(customer.id()))
                        .map(DeliveryFee::getDeliveredOn)
                        .collect(Collectors.toSet());
        DeliveryFeeRates amounts = ratesOf(admin);
        return days.stream()
                .map(day -> new DeliveryDay(day, setDays.contains(day), amounts.amountOn(day).orElse(null)))
                .toList();
    }

    private static boolean chargeable(CustomerResponse customer) {
        return customer.invoiced() && customer.deliveryFeeApplies();
    }

    /**
     * A gardener changes the fee on the days a weighing can be registered, today and yesterday; an
     * administrator on any day (AC6). Kitchens are stopped by the role check before this.
     */
    private void requireMayChange(AuthenticatedUser user, LocalDate day) {
        if (user.roles().contains(Role.ADMIN)) {
            return;
        }
        LocalDate today = LocalDate.now(clock);
        if (!day.equals(today) && !day.equals(today.minusDays(1))) {
            throw new AccessDeniedException(DAY_NOT_ALLOWED);
        }
    }

    private DeliveryFeeRates ratesOf(AuthenticatedUser user) {
        return new DeliveryFeeRates(rates.findByOrganisationIdOrderByValidFrom(user.organisationId()).stream()
                .map(rate -> new DeliveryFeeRates.Rate(rate.getValidFrom(), rate.getAmount()))
                .toList());
    }

    private void saveNew(DeliveryFeeRate rate) {
        try {
            rates.saveAndFlush(rate);
        } catch (DataIntegrityViolationException e) {
            // Two administrators saved an amount from the same date at the same moment.
            throw new ConflictException("An amount from this date was saved at the same moment. Try again");
        }
    }
}
