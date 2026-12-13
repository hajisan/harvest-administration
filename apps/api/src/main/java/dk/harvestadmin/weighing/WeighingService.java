package dk.harvestadmin.weighing;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.containers.ContainerService;
import dk.harvestadmin.crops.CropService;
import dk.harvestadmin.customers.CustomerService;
import dk.harvestadmin.prices.CropPriceService;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Weighings registered at the scale (US-VE-01). Only {@code GARDENER} registers and lists them, as
 * only gardeners have the Vejning page (docs/design/navigation.md). Kitchens read orders and prices,
 * never weighings, only what has been delivered to them in kr. (US-BE-01 AC9). Every method only sees
 * the user's own organisation (ADR-0005).
 *
 * <p>Public, because the order page asks it what has been delivered so far (ADR-0009).
 */
@Service
public class WeighingService {

    static final String CROP_ARCHIVED = "The crop is archived";
    static final String DAY_NOT_ALLOWED = "A weighing is dated today or yesterday";

    private final WeighingRepository weighings;
    private final CropService crops;
    private final CustomerService customers;
    private final ContainerService containers;
    private final CropPriceService prices;
    private final Clock clock;

    WeighingService(
            WeighingRepository weighings,
            CropService crops,
            CustomerService customers,
            ContainerService containers,
            CropPriceService prices,
            Clock clock) {
        this.weighings = weighings;
        this.crops = crops;
        this.customers = customers;
        this.containers = containers;
        this.prices = prices;
        this.clock = clock;
    }

    /**
     * Registers a weighing with the tare of its containers and the price valid on its day, both
     * copied (AC1 to AC5). It needs no harvest plan or order: without them it is a direct
     * registration, e.g. surplus for the farm shop (AC6).
     */
    @Transactional
    @PreAuthorize("hasRole('GARDENER')")
    public Weighing register(AuthenticatedUser gardener, NewWeighing request) {
        LocalDate day = allowedDay(request.weighedOn());
        if (crops.choice(gardener, request.cropId()).archived()) {
            throw new ConflictException(CROP_ARCHIVED);
        }
        customers.requireChoosable(gardener, request.customerId());
        Tare tare = tareOf(gardener, request);
        Weighing weighing = new Weighing(
                gardener.organisationId(),
                request.cropId(),
                request.customerId(),
                day,
                tare,
                request.grossGrams(),
                prices.priceOn(gardener, request.cropId(), day).orElse(null),
                gardener.id(),
                Instant.now(clock));
        return weighings.save(weighing);
    }

    /** The organisation's weighings on the day, the newest first. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('GARDENER')")
    public List<Weighing> onDay(AuthenticatedUser gardener, LocalDate day) {
        return weighings.findOnDay(gardener.organisationId(), day);
    }

    /**
     * What the customer's weighings from {@code from} to {@code to}, both included, come to in kr.
     * excluding VAT, with the price copied onto each weighing. A weighing without a price counts
     * 0 kr. ("Mangler pris"). The order page shows it as "Leveret indtil nu" for the kitchen's own
     * customer (US-BE-01 AC9), never single weighings.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('KITCHEN', 'ADMIN')")
    public BigDecimal deliveredAmount(AuthenticatedUser user, UUID customerId, LocalDate from, LocalDate to) {
        return weighings.findForCustomerBetween(user.organisationId(), customerId, from, to).stream()
                .map(Weighing::amount)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
    }

    /**
     * The day on the device, which is today or yesterday in Danish time, so a weighing queued
     * offline before midnight keeps its day (as decided in #111). Without one, today.
     */
    private LocalDate allowedDay(LocalDate weighedOn) {
        LocalDate today = LocalDate.now(clock);
        if (weighedOn == null) {
            return today;
        }
        if (!weighedOn.equals(today) && !weighedOn.equals(today.minusDays(1))) {
            throw new InvalidValueException(DAY_NOT_ALLOWED);
        }
        return weighedOn;
    }

    private Tare tareOf(AuthenticatedUser gardener, NewWeighing request) {
        if (request.containerId() == null) {
            if (request.containerCount() != null && request.containerCount() != 0) {
                throw new InvalidValueException(Tare.COUNT_WITHOUT_CONTAINER);
            }
            return Tare.none();
        }
        if (request.containerCount() == null) {
            throw new InvalidValueException("A container needs a number of containers");
        }
        int gramsEach = containers.tareGrams(gardener, request.containerId());
        return new Tare(request.containerId(), request.containerCount(), gramsEach);
    }
}
