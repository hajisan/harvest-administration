package dk.harvestadmin.harvestplans;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.NotFoundException;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The harvest plan as the kitchens order from it (US-BE-01). Public, so orders read the plan
 * through it and never through the plan's repositories or entities (ADR-0009). Every method only
 * sees the user's own organisation and leaves plans and items marked deleted out (ADR-0005).
 */
@Service
public class PlannedCropService {

    private final HarvestPlanRepository plans;
    private final HarvestPlanItemRepository items;
    private final Clock clock;

    PlannedCropService(HarvestPlanRepository plans, HarvestPlanItemRepository items, Clock clock) {
        this.plans = plans;
        this.items = items;
        this.clock = clock;
    }

    /** The week with its plan's crops. A week that does not exist in the year is rejected (400). */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public PlannedWeek week(AuthenticatedUser user, int isoYear, int isoWeek) {
        PlanWeek week = new PlanWeek(isoYear, isoWeek);
        boolean closed = week.isClosedOn(LocalDate.now(clock));
        return plans.findByWeek(user.organisationId(), isoYear, isoWeek)
                .map(plan -> new PlannedWeek(
                        week.monday(),
                        closed,
                        true,
                        items.findByPlan(user.organisationId(), plan.getId()).stream()
                                .map(item -> PlannedCrop.of(item, week, closed))
                                .toList()))
                .orElseGet(() -> new PlannedWeek(week.monday(), closed, false, List.of()));
    }

    /**
     * The plan items by id, also items removed from their plan, so every order line has its crop and
     * status (US-DH-01). Ids in another organisation are left out.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public Map<UUID, PlannedCrop> byItemIds(AuthenticatedUser user, Collection<UUID> itemIds) {
        if (itemIds.isEmpty()) {
            return Map.of();
        }
        List<HarvestPlanItem> found = items.findIncludingRemoved(user.organisationId(), itemIds);
        Map<UUID, HarvestPlan> plansById = plans
                .findAllById(found.stream().map(HarvestPlanItem::getHarvestPlanId).collect(Collectors.toSet()))
                .stream()
                .filter(plan -> plan.getOrganisationId().equals(user.organisationId()))
                .collect(Collectors.toMap(HarvestPlan::getId, Function.identity()));
        LocalDate today = LocalDate.now(clock);
        return found.stream()
                .filter(item -> plansById.containsKey(item.getHarvestPlanId()))
                .collect(Collectors.toMap(HarvestPlanItem::getId, item -> {
                    PlanWeek week = plansById.get(item.getHarvestPlanId()).getWeek();
                    return PlannedCrop.of(item, week, week.isClosedOn(today));
                }));
    }

    /**
     * The crop on the plan, locked until the transaction ends ({@code SELECT ... FOR UPDATE}).
     * Ordering and removing the crop from the plan both lock it, so a gardener cannot remove a crop
     * while a kitchen orders it. Not found when the item is in another organisation or removed.
     */
    @Transactional
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public PlannedCrop lockForOrdering(AuthenticatedUser user, UUID itemId) {
        HarvestPlanItem item = items.findInOrganisationForUpdate(user.organisationId(), itemId)
                .orElseThrow(() -> new NotFoundException("Harvest plan item"));
        HarvestPlan plan = plans.findInOrganisation(item.getHarvestPlanId(), user.organisationId())
                .orElseThrow(() -> new NotFoundException("Harvest plan item"));
        PlanWeek week = plan.getWeek();
        return PlannedCrop.of(item, week, week.isClosedOn(LocalDate.now(clock)));
    }
}
