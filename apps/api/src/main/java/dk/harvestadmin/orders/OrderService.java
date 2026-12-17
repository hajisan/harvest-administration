package dk.harvestadmin.orders;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.containers.ContainerConversion;
import dk.harvestadmin.containers.ContainerService;
import dk.harvestadmin.containers.Fraction;
import dk.harvestadmin.crops.CropService;
import dk.harvestadmin.harvestplans.PlannedCrop;
import dk.harvestadmin.harvestplans.PlannedCropService;
import dk.harvestadmin.harvestplans.PlannedWeek;
import dk.harvestadmin.prices.CustomerDayPrices;
import dk.harvestadmin.prices.PriceLookupService;
import dk.harvestadmin.users.KitchenCustomerService;
import dk.harvestadmin.weighing.WeighingService;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The kitchens' orders from the week's harvest plan (US-BE-01). Only {@code KITCHEN} reads and
 * orders, always for the customer the user is linked to (AC5). A kitchen user without a customer,
 * or with an archived one, gets 403 (AC7, AC15). Each kitchen sees the other kitchen's lines but
 * changes only its own (AC1, AC6). Every method only sees the user's own organisation (ADR-0005).
 */
@Service
class OrderService {

    static final String OTHER_CUSTOMER = "A kitchen orders only for its own customer";
    static final String NOT_ORDERABLE = "The crop cannot be ordered this week. Its own lines can only be cancelled";
    static final String CONTAINER_NOT_FOR_CROP = "The container is not one of the crop's containers";
    static final String DAY_NOT_IN_WEEK = "The day is not in the week of the crop's harvest plan";
    static final String DUPLICATE_LINE = "A line is given more than once";

    private final OrderLineRepository lines;
    private final PlannedCropService plannedCrops;
    private final KitchenCustomerService kitchens;
    private final CropService crops;
    private final ContainerService containers;
    private final PriceLookupService prices;
    private final WeighingService weighings;
    private final Clock clock;

    OrderService(
            OrderLineRepository lines,
            PlannedCropService plannedCrops,
            KitchenCustomerService kitchens,
            CropService crops,
            ContainerService containers,
            PriceLookupService prices,
            WeighingService weighings,
            Clock clock) {
        this.lines = lines;
        this.plannedCrops = plannedCrops;
        this.kitchens = kitchens;
        this.crops = crops;
        this.containers = containers;
        this.prices = prices;
        this.weighings = weighings;
        this.clock = clock;
    }

    /** One of the week's order days, and whether the kitchens can still order for it. */
    record OrderDay(LocalDate date, boolean open) {}

    /** The kitchen's price per kg for a crop on a delivery day, or {@code null} when it has none. */
    record DayPrice(LocalDate day, BigDecimal pricePerKg) {}

    /**
     * A crop on the plan as the order page shows it: the kitchen's own price per kg on each order
     * day (US-PR-02), what is left to order for both kitchens, whether it can be ordered, and both
     * kitchens' lines.
     */
    record OrderRow(
            PlannedCrop crop,
            List<DayPrice> prices,
            Optional<Fraction> left,
            boolean orderable,
            List<OrderLine> lines) {}

    /** The order page's week for the kitchen's customer. */
    record OrderWeek(
            UUID customerId, PlannedWeek week, List<OrderDay> days, List<OrderRow> rows, BigDecimal deliveredSoFar) {}

    /** One line as the kitchen saves it in a cell. Without an id it is a new line. */
    record LineInput(UUID id, Quantity quantity, String note) {}

    /**
     * The week's plan with both kitchens' lines (AC1, AC10) and what the week's weighings for the
     * kitchen's customer come to so far (AC9). A week without a plan has no rows.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('KITCHEN')")
    public OrderWeek week(AuthenticatedUser kitchen, int isoYear, int isoWeek) {
        UUID customerId = kitchens.customerOf(kitchen);
        PlannedWeek week = plannedCrops.week(kitchen, isoYear, isoWeek);
        LocalDate today = today();
        List<OrderDay> days = OrderWindow.orderDays(week.monday()).stream()
                .map(day -> new OrderDay(day, !week.closed() && OrderWindow.isOpen(day, today)))
                .toList();
        List<OrderRow> rows = rows(kitchen, week.crops());
        BigDecimal delivered = weighings.deliveredAmount(
                kitchen, customerId, week.monday(), week.monday().plusDays(6));
        return new OrderWeek(customerId, week, days, rows, delivered);
    }

    /**
     * Replaces the kitchen's own lines in one cell, the crop on one day, in one go: lines with an id
     * are changed, lines without one are added, and own lines left out are cancelled (AC2, AC11).
     * Ordering more than the plan is allowed (AC3). Only the crop's containers can be chosen for a
     * new or changed line (AC4). A crop with status Pause or Slut cannot be ordered or changed, but
     * its lines can always be cancelled while the day is open (decided on US-BE-01).
     *
     * @param customerId the customer the kitchen means to order for, or {@code null} for its own.
     *     Another customer is rejected (403, AC6).
     */
    @Transactional
    @PreAuthorize("hasRole('KITCHEN')")
    public OrderRow saveCell(
            AuthenticatedUser kitchen, UUID itemId, LocalDate day, UUID customerId, List<LineInput> inputs) {
        UUID ownCustomer = kitchens.customerOf(kitchen);
        if (customerId != null && !customerId.equals(ownCustomer)) {
            throw new AccessDeniedException(OTHER_CUSTOMER);
        }
        PlannedCrop crop = plannedCrops.lockForOrdering(kitchen, itemId);
        requireOpenDay(crop, day);

        Map<UUID, OrderLine> cell = lines.findCell(kitchen.organisationId(), itemId, day).stream()
                .collect(Collectors.toMap(OrderLine::getId, Function.identity()));
        boolean orderable = crop.status().canBeOrdered();
        Set<UUID> cropContainers = crops.choice(kitchen, crop.cropId()).containerIds();
        Set<UUID> kept = new HashSet<>();
        Instant now = Instant.now(clock);

        for (LineInput input : inputs) {
            if (input.id() == null) {
                requireOrderable(orderable);
                requireCropContainer(cropContainers, input.quantity().containerId());
                lines.save(new OrderLine(
                        kitchen.organisationId(), itemId, ownCustomer, day, input.quantity(), input.note(),
                        kitchen.id(), now));
                continue;
            }
            OrderLine line = ownLine(cell, input.id(), ownCustomer);
            if (!kept.add(line.getId())) {
                throw new InvalidValueException(DUPLICATE_LINE);
            }
            if (!line.has(input.quantity(), input.note())) {
                requireOrderable(orderable);
                if (!line.getContainerId().equals(input.quantity().containerId())) {
                    requireCropContainer(cropContainers, input.quantity().containerId());
                }
                line.change(input.quantity(), input.note());
            }
        }
        cell.values().stream()
                .filter(line -> line.getCustomerId().equals(ownCustomer) && !kept.contains(line.getId()))
                .forEach(line -> line.markDeleted(kitchen.id(), now));
        lines.flush();
        return rows(kitchen, List.of(crop)).getFirst();
    }

    private List<OrderRow> rows(AuthenticatedUser kitchen, List<PlannedCrop> plannedCrops) {
        if (plannedCrops.isEmpty()) {
            return List.of();
        }
        List<LocalDate> orderDays = OrderWindow.orderDays(plannedCrops.getFirst().monday());
        CustomerDayPrices kitchenPrices = prices.kitchenPrices(
                kitchen,
                plannedCrops.stream().map(PlannedCrop::cropId).collect(Collectors.toSet()),
                orderDays.getFirst(),
                orderDays.getLast());
        Map<UUID, List<OrderLine>> linesByItem = lines
                .findByItems(kitchen.organisationId(), plannedCrops.stream().map(PlannedCrop::itemId).toList())
                .stream()
                .collect(Collectors.groupingBy(OrderLine::getHarvestPlanItemId));
        ContainerConversion conversion = containers.conversion(kitchen);
        return plannedCrops.stream()
                .map(crop -> {
                    List<OrderLine> itemLines = linesByItem.getOrDefault(crop.itemId(), List.of());
                    Quantity planned =
                            crop.hasQuantity() ? new Quantity(crop.containerCount(), crop.containerId()) : null;
                    List<DayPrice> dayPrices = orderDays.stream()
                            .map(day -> new DayPrice(
                                    day, kitchenPrices.pricePerKgOn(crop.cropId(), day).orElse(null)))
                            .toList();
                    return new OrderRow(
                            crop,
                            dayPrices,
                            LeftToOrder.of(planned, itemLines.stream().map(OrderLine::quantity).toList(), conversion),
                            crop.status().canBeOrdered() && !crop.closed(),
                            itemLines);
                })
                .toList();
    }

    /** Monday to Saturday of the crop's week (400), from today onwards and not in a closed week (409). */
    private void requireOpenDay(PlannedCrop crop, LocalDate day) {
        if (day.isBefore(crop.monday()) || day.isAfter(crop.monday().plusDays(6))) {
            throw new InvalidValueException(DAY_NOT_IN_WEEK);
        }
        if (!OrderWindow.isOrderDay(day)) {
            throw new InvalidValueException(OrderWindow.NOT_AN_ORDER_DAY);
        }
        if (crop.closed() || !OrderWindow.isOpen(day, today())) {
            throw new ConflictException(OrderWindow.DAY_CLOSED);
        }
    }

    /** The kitchen's own line in the cell. The other kitchen's line is forbidden (AC6), others are not found. */
    private static OrderLine ownLine(Map<UUID, OrderLine> cell, UUID id, UUID ownCustomer) {
        OrderLine line = cell.get(id);
        if (line == null) {
            throw new NotFoundException("Order line");
        }
        if (!line.getCustomerId().equals(ownCustomer)) {
            throw new AccessDeniedException(OTHER_CUSTOMER);
        }
        return line;
    }

    private static void requireOrderable(boolean orderable) {
        if (!orderable) {
            throw new ConflictException(NOT_ORDERABLE);
        }
    }

    private static void requireCropContainer(Set<UUID> cropContainers, UUID containerId) {
        if (!cropContainers.contains(containerId)) {
            throw new InvalidValueException(CONTAINER_NOT_FOR_CROP);
        }
    }

    private LocalDate today() {
        return LocalDate.now(clock);
    }
}
