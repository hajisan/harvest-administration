package dk.harvestadmin.overview;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.customers.CustomerService;
import dk.harvestadmin.weighing.WeighingService;
import java.time.LocalDate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The overview of what was harvested and sold in a period, per customer and in total (US-OV-01)
 * and per crop (US-OV-02).
 * Only {@code ADMIN} sees it, in the navigation and in the API (docs/design/navigation.md). Every
 * method only sees the user's own organisation (ADR-0005).
 */
@Service
class OverviewService {

    static final String START_AFTER_END = "The period must not start after it ends";

    private final WeighingService weighings;
    private final CustomerService customers;

    OverviewService(WeighingService weighings, CustomerService customers) {
        this.weighings = weighings;
        this.customers = customers;
    }

    /**
     * The totals from {@code from} to {@code to}, both included. A week, a month, a year or any
     * other period is just its first and last day, and each weighing counts on its own date (BR-07).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public PeriodTotals totals(AuthenticatedUser admin, LocalDate from, LocalDate to) {
        if (from.isAfter(to)) {
            throw new InvalidValueException(START_AFTER_END);
        }
        return PeriodTotals.of(customers.listAll(admin), weighings.totalsBetween(admin, from, to));
    }

    /**
     * The totals per crop and customer from {@code from} to {@code to}, both included (US-OV-02), by
     * the same rules as {@link #totals}, so each customer's crops add up to its total.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public CropTotals cropTotals(AuthenticatedUser admin, LocalDate from, LocalDate to) {
        if (from.isAfter(to)) {
            throw new InvalidValueException(START_AFTER_END);
        }
        return CropTotals.of(weighings.cropTotalsBetween(admin, from, to));
    }
}
