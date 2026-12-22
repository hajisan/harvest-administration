package dk.harvestadmin.harvestplans;

import dk.harvestadmin.common.InvalidValueException;
import java.util.UUID;

/**
 * What is set on several crops of the week's plan at once (US-HL-04): a status or a quantity, never
 * both. Then a crop that cannot use the container is left as it is, and nobody has to wonder whether
 * it got the status. What is not set here is not touched, and the note never is.
 */
record PlanItemChange(HarvestPlanItemStatus status, Integer containerCount, UUID containerId) {

    PlanItemChange {
        PlanItemDetails.requireValidQuantity(containerCount, containerId);
        if ((status == null) == (containerId == null)) {
            throw new InvalidValueException("Set either a status or a quantity");
        }
    }

    boolean setsQuantity() {
        return containerId != null;
    }
}
