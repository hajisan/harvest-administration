package dk.harvestadmin.overview;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.crops.CropService;
import dk.harvestadmin.customers.CustomerService;
import dk.harvestadmin.organisation.OrganisationResponse;
import dk.harvestadmin.organisation.OrganisationService;
import dk.harvestadmin.weighing.WeighingService;
import java.time.Clock;
import java.time.LocalDate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The harvest record for the organic inspection (US-OV-05). Only {@code ADMIN} sees it, in the
 * navigation and in the API (AC4), and only for the user's own organisation (ADR-0005).
 */
@Service
class HarvestRecordService {

    private final WeighingService weighings;
    private final CustomerService customers;
    private final CropService crops;
    private final OrganisationService organisations;
    private final Clock clock;

    HarvestRecordService(
            WeighingService weighings,
            CustomerService customers,
            CropService crops,
            OrganisationService organisations,
            Clock clock) {
        this.weighings = weighings;
        this.customers = customers;
        this.crops = crops;
        this.organisations = organisations;
        this.clock = clock;
    }

    /**
     * The record from {@code from} to {@code to}, both included, made today. Each weighing counts on
     * its own date (BR-07), by the same rules as the overview's totals.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public HarvestRecord record(AuthenticatedUser admin, LocalDate from, LocalDate to) {
        if (from.isAfter(to)) {
            throw new InvalidValueException(OverviewService.START_AFTER_END);
        }
        OrganisationResponse organisation = organisations.own(admin);
        HarvestRecord.Head head = new HarvestRecord.Head(
                organisation.name(), organisation.organicCertNumber(), from, to, LocalDate.now(clock));
        return HarvestRecord.of(
                head,
                customers.listAll(admin),
                crops.listAll(admin),
                crops.listAllCategories(admin),
                weighings.dayTotalsBetween(admin, from, to));
    }
}
