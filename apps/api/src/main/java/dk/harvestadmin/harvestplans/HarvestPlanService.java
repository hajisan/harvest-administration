package dk.harvestadmin.harvestplans;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.crops.Crop;
import dk.harvestadmin.crops.CropChoice;
import dk.harvestadmin.crops.CropService;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The week's harvest plan (US-HL-01) and its crops (US-HL-02). {@code GARDENER} and {@code ADMIN} read
 * plans. {@code KITCHEN} does not: it sees what it can order on the order page, which reads the plan
 * through {@link PlannedCropService} (US-BE-01, US-AU-04). Only {@code GARDENER} creates plans and
 * adds, changes and removes their crops, as only gardeners have the Høstliste page
 * (docs/design/navigation.md). A closed week cannot be changed. Every method only sees the user's own
 * organisation and leaves plans and items marked deleted out (ADR-0005).
 */
@Service
class HarvestPlanService {

    static final String WEEK_CLOSED = "The week is closed and its harvest plan cannot be created or changed";
    static final String WEEK_HAS_PLAN = "The week already has a harvest plan";
    static final String CROP_ON_PLAN = "The crop is already on the week's harvest plan";
    static final String CROP_ARCHIVED = "The crop is archived";
    static final String CROPS_NOT_ADDED = "No crops were added, because some of them cannot be";
    static final String CROPS_NOT_CHANGED = "No crops were changed, because some of them are no longer on the plan";
    static final String CROP_TWICE = "A crop is in the list more than once";
    /** The web app tells this conflict apart from a closed week by its text. */
    static final String CROP_HAS_ORDERS = "The crop has orders. Set it to FINISHED instead";

    private final HarvestPlanRepository plans;
    private final HarvestPlanItemRepository items;
    private final CropService crops;
    private final PlanItemOrders orders;
    private final Clock clock;

    HarvestPlanService(
            HarvestPlanRepository plans,
            HarvestPlanItemRepository items,
            CropService crops,
            PlanItemOrders orders,
            Clock clock) {
        this.plans = plans;
        this.items = items;
        this.crops = crops;
        this.orders = orders;
        this.clock = clock;
    }

    /** A plan with its items, and whether its week is closed. */
    record PlanWithItems(HarvestPlan plan, List<HarvestPlanItem> items, boolean closed) {}

    /** What the Høstliste page needs for a week: its plan, if any, and whether it can be created. */
    record WeekOverview(PlanWeek week, boolean closed, boolean previousWeekHasPlan, Optional<PlanWithItems> plan) {}

    /** One of several crops to add, with its status, quantity and note. */
    record NewItem(UUID cropId, PlanItemDetails details) {}

    /** The items changed together, and the crops that could not use the container (US-HL-04 AC2). */
    record ChangedItems(List<HarvestPlanItem> changed, List<UUID> notChangedCropIds) {}

    /** Every plan in the organisation, the newest week first. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public List<HarvestPlan> list(AuthenticatedUser user) {
        return plans.findAllInOrganisation(user.organisationId());
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public PlanWithItems get(AuthenticatedUser user, UUID id) {
        HarvestPlan plan = plans.findInOrganisation(id, user.organisationId())
                .orElseThrow(() -> new NotFoundException("Harvest plan"));
        return withItems(user, plan);
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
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

    /**
     * Adds a crop that is not archived and not already on the plan, with its status, quantity and
     * note (US-HL-02 AC7). A crop that was removed can be added again.
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public HarvestPlanItem addItem(AuthenticatedUser gardener, UUID planId, UUID cropId, PlanItemDetails details) {
        HarvestPlan plan = openPlan(gardener, planId);
        CropChoice crop = crops.choice(gardener, cropId);
        if (crop.archived()) {
            throw new ConflictException(CROP_ARCHIVED);
        }
        boolean onPlan = items.findByPlan(gardener.organisationId(), planId).stream()
                .anyMatch(item -> item.getCropId().equals(cropId));
        if (onPlan) {
            throw new ConflictException(CROP_ON_PLAN);
        }
        return saveAndFlush(HarvestPlanItem.added(plan, cropId, crop.containerIds(), details));
    }

    /**
     * Adds several crops at once, all or none (US-HL-07 AC4). If some of them are archived or already
     * on the plan, none are added, and the conflict says which. The plan is locked first, so another
     * gardener's crop is either seen here or waits.
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public List<HarvestPlanItem> addItems(AuthenticatedUser gardener, UUID planId, List<NewItem> newItems) {
        HarvestPlan plan = open(plans.findInOrganisationForUpdate(planId, gardener.organisationId()));
        Set<UUID> cropIds = eachOnce(newItems.stream().map(NewItem::cropId).toList());
        Map<UUID, CropChoice> choices = crops.choices(gardener, cropIds);
        Set<UUID> onPlan = items.findByPlan(gardener.organisationId(), planId).stream()
                .map(HarvestPlanItem::getCropId)
                .collect(Collectors.toSet());
        List<RejectedCrop> rejected = newItems.stream()
                .map(item -> choices.get(item.cropId()))
                .flatMap(crop -> RejectedCrop.check(crop, onPlan).stream())
                .toList();
        if (!rejected.isEmpty()) {
            throw new ConflictException(CROPS_NOT_ADDED, Map.of(CropsNotAddedResponse.CROPS, rejected));
        }
        return items.saveAll(newItems.stream()
                .map(item -> HarvestPlanItem.added(
                        plan, item.cropId(), choices.get(item.cropId()).containerIds(), item.details()))
                .toList());
    }

    /**
     * Sets a crop's status, quantity or note on the plan (US-HL-02 AC1, AC4 and AC6). Only what is in
     * the change is set, so another gardener's change to the rest is kept (#175).
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public HarvestPlanItem changeItem(
            AuthenticatedUser gardener, UUID planId, UUID itemId, SingleItemChange change) {
        HarvestPlanItem item = openItem(gardener, planId, itemId);
        item.change(change, crops.choice(gardener, item.getCropId()).containerIds());
        return item;
    }

    /**
     * Sets a status or a quantity on several crops at once (US-HL-04), and nothing else on them. A
     * crop that cannot use the container is left as it is and named in the answer (AC2). If a crop
     * has been removed from the plan, none are changed, and the conflict says which. Orders are not
     * touched, as when one crop is changed.
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public ChangedItems changeItems(
            AuthenticatedUser gardener, UUID planId, List<UUID> cropIds, PlanItemChange change) {
        openPlan(gardener, planId);
        Set<UUID> wanted = eachOnce(cropIds);
        Map<UUID, HarvestPlanItem> planned =
                items.findCropsInPlanForUpdate(gardener.organisationId(), planId, wanted).stream()
                        .collect(Collectors.toMap(HarvestPlanItem::getCropId, Function.identity()));
        Map<UUID, CropChoice> choices = crops.choices(gardener, wanted);
        List<UUID> removed =
                cropIds.stream().filter(cropId -> !planned.containsKey(cropId)).toList();
        if (!removed.isEmpty()) {
            throw new ConflictException(
                    CROPS_NOT_CHANGED, Map.of(CropsNotChangedResponse.REMOVED_CROP_IDS, removed));
        }
        List<HarvestPlanItem> changed = new ArrayList<>();
        List<UUID> notChanged = new ArrayList<>();
        for (UUID cropId : cropIds) {
            HarvestPlanItem item = planned.get(cropId);
            if (item.changeIfPossible(change, choices.get(cropId).containerIds())) {
                changed.add(item);
            } else {
                notChanged.add(cropId);
            }
        }
        return new ChangedItems(changed, notChanged);
    }

    /**
     * The crops on the plan that kitchens have ordered, so the gardener can see it before changing
     * several of them (US-HL-04).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('GARDENER')")
    public List<UUID> orderedCrops(AuthenticatedUser gardener, UUID planId) {
        List<HarvestPlanItem> planned = get(gardener, planId).items();
        Set<UUID> ordered = orders.withOrders(
                gardener.organisationId(), planned.stream().map(HarvestPlanItem::getId).toList());
        return planned.stream()
                .filter(item -> ordered.contains(item.getId()))
                .map(HarvestPlanItem::getCropId)
                .toList();
    }

    /**
     * Removes a crop from the plan. The row stays, marked deleted with who and when (AC7, BR-10). A
     * crop the kitchens have ordered stays: the gardener sets it to Slut instead (US-BE-01). The item
     * is locked first, so a kitchen cannot order it while it is removed.
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public void removeItem(AuthenticatedUser gardener, UUID planId, UUID itemId) {
        HarvestPlanItem item = openItem(gardener, planId, itemId);
        if (orders.hasOrders(gardener.organisationId(), itemId)) {
            throw new ConflictException(CROP_HAS_ORDERS);
        }
        item.markDeleted(gardener.id(), Instant.now(clock));
    }

    private static Set<UUID> eachOnce(List<UUID> cropIds) {
        Set<UUID> unique = Set.copyOf(cropIds);
        if (unique.size() < cropIds.size()) {
            throw new InvalidValueException(CROP_TWICE);
        }
        return unique;
    }

    /** The plan, if it is in the user's organisation and its week is still open (AC8). */
    private HarvestPlan openPlan(AuthenticatedUser gardener, UUID planId) {
        return open(plans.findInOrganisation(planId, gardener.organisationId()));
    }

    private HarvestPlan open(Optional<HarvestPlan> found) {
        HarvestPlan plan = found.orElseThrow(() -> new NotFoundException("Harvest plan"));
        if (plan.getWeek().isClosedOn(today())) {
            throw new ConflictException(WEEK_CLOSED);
        }
        return plan;
    }

    private HarvestPlanItem openItem(AuthenticatedUser gardener, UUID planId, UUID itemId) {
        openPlan(gardener, planId);
        return items.findInPlanForUpdate(gardener.organisationId(), planId, itemId)
                .orElseThrow(() -> new NotFoundException("Harvest plan item"));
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

    /** Saves now, so two gardeners adding the same crop at once get a conflict, not an error. */
    private HarvestPlanItem saveAndFlush(HarvestPlanItem item) {
        try {
            return items.saveAndFlush(item);
        } catch (DataIntegrityViolationException e) {
            // The unique index harvest_plan_item_one_per_crop decides.
            throw new ConflictException(CROP_ON_PLAN);
        }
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
