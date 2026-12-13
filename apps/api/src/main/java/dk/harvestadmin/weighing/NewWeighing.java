package dk.harvestadmin.weighing;

import java.time.LocalDate;
import java.util.UUID;

/**
 * What the gardener registers at the scale. {@code containerId} and {@code containerCount} are both
 * set or both missing, and {@code weighedOn} is the day on the device, or missing for today.
 */
record NewWeighing(
        UUID cropId,
        UUID customerId,
        UUID containerId,
        Integer containerCount,
        int grossGrams,
        LocalDate weighedOn) {}
