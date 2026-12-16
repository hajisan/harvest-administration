package dk.harvestadmin.weighing;

import java.util.UUID;

/**
 * The corrected values of a weighing (US-VE-02 AC1). Without a container, {@code containerCount}
 * is {@code null} or 0.
 */
record WeighingCorrection(UUID cropId, UUID customerId, UUID containerId, Integer containerCount, int grossGrams) {}
