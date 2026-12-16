package dk.harvestadmin.orders;

import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.weighing.WeighingDeletedFromOrderLine;
import dk.harvestadmin.weighing.WeighingRestoringOnOrderLine;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Keeps an order line in step with its weighings when one is deleted or restored (US-VE-02,
 * US-VE-04). Runs in the transaction that deletes or restores the weighing. Who may do that was
 * checked by the weighing service.
 */
@Component
class OrderLineWeighingListener {

    static final String LINE_NOT_HARVESTED = "The weighing's order line is no longer harvested";

    private final OrderLineRepository lines;

    OrderLineWeighingListener(OrderLineRepository lines) {
        this.lines = lines;
    }

    /**
     * A closed line counts as weighed, and only a line with weighings can be closed. When the last
     * weighing is deleted, the line is reopened, so the gardener can weigh on it again or mark it not
     * harvested.
     */
    @EventListener
    void reopenTheLineWithoutWeighings(WeighingDeletedFromOrderLine deleted) {
        if (deleted.weighingsLeft()) {
            return;
        }
        lines.lockInOrganisation(deleted.organisationId(), deleted.orderLineId())
                .ifPresent(line -> line.setClosed(false, null, null));
    }

    /**
     * Only a harvested line has weighings. A line cancelled by the kitchen or marked not harvested
     * since the weighing was deleted stops the restore (409). The line is locked, so it cannot be
     * marked not harvested while the weighing is restored.
     */
    @EventListener
    void requireTheLineHarvested(WeighingRestoringOnOrderLine restoring) {
        boolean harvested = lines.lockInOrganisation(restoring.organisationId(), restoring.orderLineId())
                .map(OrderLine::isHarvested)
                .orElse(false);
        if (!harvested) {
            throw new ConflictException(LINE_NOT_HARVESTED);
        }
    }
}
