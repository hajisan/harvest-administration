package dk.harvestadmin.statements;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.customers.CustomerResponse;
import dk.harvestadmin.customers.CustomerService;
import dk.harvestadmin.deliveryfees.DeliveryFeeService;
import dk.harvestadmin.organisation.OrganisationResponse;
import dk.harvestadmin.organisation.OrganisationService;
import dk.harvestadmin.unweighedlines.UnweighedLineService;
import dk.harvestadmin.weighing.WeighingService;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The monthly statement per customer, the basis for the monthly invoice (US-MO-01). Only
 * {@code ADMIN} sees it, in the navigation and in the API (AC8, docs/design/navigation.md), and only
 * for the user's own organisation (ADR-0005).
 */
@Service
class MonthlyStatementService {

    static final String NOT_INVOICED = "The customer is not invoiced and has no monthly statement";

    private final WeighingService weighings;
    private final CustomerService customers;
    private final OrganisationService organisations;
    private final DeliveryFeeService deliveryFees;
    private final UnweighedLineService unweighedLines;

    MonthlyStatementService(
            WeighingService weighings,
            CustomerService customers,
            OrganisationService organisations,
            DeliveryFeeService deliveryFees,
            UnweighedLineService unweighedLines) {
        this.weighings = weighings;
        this.customers = customers;
        this.organisations = organisations;
        this.deliveryFees = deliveryFees;
        this.unweighedLines = unweighedLines;
    }

    /**
     * The customer's statement for the month as it stands now. Each weighing counts in the month of
     * its own date (BR-07). A customer that is not invoiced, such as the farm shop, has none (AC2),
     * decided by its setting and never its name. An archived customer still has its statements.
     * The delivery days are the days with weighings, each with its delivery fee (US-PR-07), and the
     * lines without a weighing are those dated in the month (US-MO-04).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public MonthlyStatement statement(AuthenticatedUser admin, UUID customerId, YearMonth month) {
        CustomerResponse customer = customers.get(admin, customerId);
        if (!customer.invoiced()) {
            throw new ConflictException(NOT_INVOICED);
        }
        OrganisationResponse organisation = organisations.own(admin);
        LocalDate from = month.atDay(1);
        LocalDate to = month.atEndOfMonth();
        return MonthlyStatement.of(
                customer,
                month,
                organisation.name(),
                organisation.organicCertNumber(),
                weighings.statementLinesBetween(admin, customerId, from, to),
                deliveryFees.deliveryDays(admin, customer, weighings.deliveryDaysBetween(admin, customerId, from, to)),
                unweighedLines.between(admin, customerId, from, to));
    }
}
