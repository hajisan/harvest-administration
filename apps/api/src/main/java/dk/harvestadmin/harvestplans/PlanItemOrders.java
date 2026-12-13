package dk.harvestadmin.harvestplans;

import java.util.UUID;

/**
 * Whether kitchens have ordered a crop on the plan. A crop with orders cannot be removed from the
 * plan: the gardener sets it to Slut instead (decided on US-BE-01). The orders feature implements
 * it, so the harvest plan does not depend on orders, which depend on the plan (ADR-0009).
 */
public interface PlanItemOrders {

    /** Whether the plan item has order lines that are not marked deleted. */
    boolean hasOrders(UUID organisationId, UUID itemId);
}
