package dk.harvestadmin.weighing;

import java.util.UUID;

/**
 * Published inside the transaction that deletes a weighing made on an order line (US-VE-02), so
 * today's harvest can reopen a closed line that has no weighings left: a closed line counts as
 * weighed, and only a line with weighings can be closed (US-VE-04). An event rather than a call,
 * because today's harvest already asks weighing for the line's weighings (ADR-0009: no cycles).
 *
 * @param weighingsLeft whether the line still has weighings that are not deleted
 */
public record WeighingDeletedFromOrderLine(UUID organisationId, UUID orderLineId, boolean weighingsLeft) {}
