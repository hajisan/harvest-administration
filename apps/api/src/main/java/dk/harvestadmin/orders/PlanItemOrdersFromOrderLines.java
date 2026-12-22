package dk.harvestadmin.orders;

import dk.harvestadmin.harvestplans.PlanItemOrders;
import java.util.Collection;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Tells the harvest plan whether kitchens have ordered a crop, so it is not removed (US-BE-01). */
@Component
class PlanItemOrdersFromOrderLines implements PlanItemOrders {

    private final OrderLineRepository lines;

    PlanItemOrdersFromOrderLines(OrderLineRepository lines) {
        this.lines = lines;
    }

    @Override
    public boolean hasOrders(UUID organisationId, UUID itemId) {
        return lines.existsForItem(organisationId, itemId);
    }

    @Override
    public Set<UUID> withOrders(UUID organisationId, Collection<UUID> itemIds) {
        return lines.findItemsWithLines(organisationId, itemIds);
    }
}
