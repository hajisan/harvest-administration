package dk.harvestadmin.harvestplans;

import dk.harvestadmin.common.InvalidValueException;
import java.util.UUID;

/**
 * What a crop gets when it is added to the week's plan (US-HL-02): its status, the quantity as
 * number × container (D5 in docs/design/data-model.md) and a note to the kitchens. The quantity is
 * optional but comes in pairs. A blank note is no note.
 */
record PlanItemDetails(HarvestPlanItemStatus status, Integer containerCount, UUID containerId, String note) {

    static final int MAX_CONTAINER_COUNT = 999;
    static final int MAX_NOTE_LENGTH = 500;

    PlanItemDetails {
        if (status == null) {
            throw new InvalidValueException("A status is required");
        }
        requireValidQuantity(containerCount, containerId);
        note = note == null || note.isBlank() ? null : note.strip();
        if (note != null) {
            requireValidNote(note);
        }
    }

    static void requireValidNote(String note) {
        if (note.length() > MAX_NOTE_LENGTH) {
            throw new InvalidValueException("A note has at most " + MAX_NOTE_LENGTH + " characters");
        }
    }

    /** A quantity is optional, but its number and container come together. */
    static void requireValidQuantity(Integer containerCount, UUID containerId) {
        if ((containerCount == null) != (containerId == null)) {
            throw new InvalidValueException("A quantity needs both a number and a container");
        }
        if (containerCount != null && (containerCount < 1 || containerCount > MAX_CONTAINER_COUNT)) {
            throw new InvalidValueException("The number of containers is from 1 to " + MAX_CONTAINER_COUNT);
        }
    }

    boolean hasQuantity() {
        return containerId != null;
    }
}
