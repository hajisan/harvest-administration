package dk.harvestadmin.weighing;

import java.time.LocalDate;
import java.util.UUID;

/**
 * What the gardener registers at the scale. {@code containerId} and {@code containerCount} are both
 * set or both missing, and {@code weighedOn} is the day on the device, or missing for today.
 * {@code idempotencyKey} is the device's key for the entry (US-OF-01).
 */
record NewWeighing(
        UUID idempotencyKey,
        UUID cropId,
        UUID customerId,
        UUID containerId,
        Integer containerCount,
        int grossGrams,
        LocalDate weighedOn) {}
