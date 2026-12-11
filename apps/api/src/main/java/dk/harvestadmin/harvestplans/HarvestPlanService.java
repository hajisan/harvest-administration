package dk.harvestadmin.harvestplans;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.crops.Crop;
import dk.harvestadmin.crops.CropService;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The week's harvest plan (US-HL-01). Every role reads plans: kitchens will order from them
 * (US-BE-01). Only {@code GARDENER} creates them, as only gardeners have the Høstliste page
 * (docs/design/navigation.md, US-AU-04). Every method only sees the user's own organisation and
 * leaves plans and items marked deleted out (ADR-0005).
 */
@Service
class HarvestPlanService {

    static final String WEEK_CLOSED = "The week is closed and its harvest plan cannot be created or changed";
    static final String WEEK_HAS_PLAN = "The week already has a harvest plan";

    private final HarvestPlanRepository plans;
    private final HarvestPlanItemRepository items;
    private final CropService crops;
    private final Clock clock;

    HarvestPlanService(
            HarvestPlanRepository plans, HarvestPlanItemRepository items, CropService crops, Clock clock) {
        this.plans = plans;
        this.items = items;
        this.crops = crops;
        this.clock = clock;
    }

    /** A plan with its items, and whether its week is closed. */
    record PlanWithItems(HarvestPlan plan, List<HarvestPlanItem> items, boolean closed) {}

    /** What the Høstliste page needs for a week: its plan, if any, and whether it can be created. */
    record WeekOverview(PlanWeek week, boolean closed, boolean previousWeekHasPlan, Optional<PlanWithItems> plan) {}

    /** Every plan in the organisation, the newest week first. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public List<HarvestPlan> list(AuthenticatedUser user) {
        return plans.findAllInOrganisation(user.organisationId());
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public PlanWithItems get(AuthenticatedUser user, UUID id) {
        HarvestPlan plan = plans.findInOrganisation(id, user.organisationId())
                .orElseThrow(() -> new NotFoundException("Harvest plan"));
        return withItems(user, plan);
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public WeekOverview week(AuthenticatedUser user, int isoYear, int isoWeek) {
        PlanWeek week = new PlanWeek(isoYear, isoWeek);
        return new WeekOverview(
                week,
                week.isClosedOn(today()),
                find(user, week.previous()).isPresent(),
                find(user, week).map(plan -> withItems(user, plan)));
    }

    /**
     * Creates the week's plan as a copy of the week before: the same crops, statuses and quantities
     * (AC1). Without a plan the week before, the new plan starts empty (AC2). Archived crops are left
     * out, because they can no longer be chosen.
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public PlanWithItems create(AuthenticatedUser gardener, int isoYear, int isoWeek) {
        PlanWeek week = new PlanWeek(isoYear, isoWeek);
        if (week.isClosedOn(today())) {
            throw new ConflictException(WEEK_CLOSED);
        }
        if (find(gardener, week).isPresent()) {
            throw new ConflictException(WEEK_HAS_PLAN);
        }
        HarvestPlan plan = saveAndFlush(new HarvestPlan(gardener.organisationId(), week));
        find(gardener, week.previous()).ifPresent(previous -> {
            Set<UUID> activeCrops =
                    crops.list(gardener, false).stream().map(Crop::getId).collect(Collectors.toSet());
            items.saveAll(items.findByPlan(gardener.organisationId(), previous.getId()).stream()
                    .filter(item -> activeCrops.contains(item.getCropId()))
                    .map(item -> item.copyTo(plan))
                    .toList());
        });
        return withItems(gardener, plan);
    }

    private Optional<HarvestPlan> find(AuthenticatedUser user, PlanWeek week) {
        return plans.findByWeek(user.organisationId(), week.isoYear(), week.isoWeek());
    }

    private PlanWithItems withItems(AuthenticatedUser user, HarvestPlan plan) {
        return new PlanWithItems(
                plan, items.findByPlan(user.organisationId(), plan.getId()), plan.getWeek().isClosedOn(today()));
    }

    private LocalDate today() {
        return LocalDate.now(clock);
    }

    /** Saves now, so two gardeners creating the same week at once get a conflict, not an error. */
    private HarvestPlan saveAndFlush(HarvestPlan plan) {
        try {
            return plans.saveAndFlush(plan);
        } catch (DataIntegrityViolationException e) {
            // The unique index harvest_plan_one_per_week decides.
            throw new ConflictException(WEEK_HAS_PLAN);
        }
    }
}
