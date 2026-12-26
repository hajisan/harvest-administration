package dk.harvestadmin.weighing;

import java.time.Instant;
import java.util.UUID;

/**
 * A weighing made against an order line, as today's harvest reads it to see how much of the line is
 * weighed (US-VE-04). {@code containerId} is {@code null} and {@code containerCount} 0 when the
 * produce was weighed without a container.
 */
public record LineWeighing(
        UUID id, UUID orderLineId, UUID containerId, int containerCount, int netGrams, Instant createdAt,
        Instant registeredAt) {

    static LineWeighing from(Weighing weighing) {
        return new LineWeighing(
                weighing.getId(),
                weighing.getOrderLineId(),
                weighing.getContainerId(),
                weighing.getContainerCount(),
                weighing.getNetGrams(),
                weighing.getCreatedAt(),
                weighing.getRegisteredAt());
    }
}
