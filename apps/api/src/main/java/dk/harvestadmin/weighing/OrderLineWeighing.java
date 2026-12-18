package dk.harvestadmin.weighing;

import java.time.LocalDate;
import java.util.UUID;

/**
 * A weighing against a kitchen's order line, as today's harvest asks for it (US-VE-04). The crop,
 * the customer and the day are the line's, checked by the caller. {@code containerId} and
 * {@code containerCount} are both set or both missing. {@code idempotencyKey} is the device's key
 * for the entry (US-OF-01).
 */
public record OrderLineWeighing(
        UUID idempotencyKey,
        UUID orderLineId,
        UUID cropId,
        UUID customerId,
        LocalDate weighedOn,
        UUID containerId,
        Integer containerCount,
        int grossGrams) {}
