package dk.harvestadmin.harvestplans;

import dk.harvestadmin.common.InvalidValueException;
import java.util.UUID;

/**
 * What is changed on one crop of the week's plan (US-HL-02): at least one of its status, quantity
 * and note. {@code null} means not sent, and what is not sent is not touched (#175). The number and
 * the container are one value. A blank note removes the note and is kept here as an empty text, so
 * it is not mistaken for a note that was not sent.
 */
record SingleItemChange(HarvestPlanItemStatus status, Integer containerCount, UUID containerId, String note) {

    static final String NOTHING_CHANGED = "Send at least one of status, quantity and note";

    SingleItemChange {
        PlanItemDetails.requireValidQuantity(containerCount, containerId);
        if (note != null) {
            note = note.strip();
            PlanItemDetails.requireValidNote(note);
        }
        if (status == null && containerId == null && note == null) {
            throw new InvalidValueException(NOTHING_CHANGED);
        }
    }

    boolean setsStatus() {
        return status != null;
    }

    boolean setsQuantity() {
        return containerId != null;
    }

    boolean setsNote() {
        return note != null;
    }
}
