package dk.harvestadmin.weighing;

import java.util.UUID;

/**
 * Published inside the transaction that restores a weighing made on an order line, before it is
 * restored (US-VE-02 AC4). Today's harvest rejects it with a conflict if the line has since been
 * cancelled or marked not harvested, because only a harvested line can have weighings (US-VE-04).
 */
public record WeighingRestoringOnOrderLine(UUID organisationId, UUID orderLineId) {}
