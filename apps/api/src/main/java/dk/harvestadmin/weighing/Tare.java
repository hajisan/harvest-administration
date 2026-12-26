package dk.harvestadmin.weighing;

import dk.harvestadmin.common.InvalidValueException;
import java.util.UUID;

/**
 * The empty containers on the scale: which container, how many, and the tare of one as it was when
 * weighed. Without a container nothing is subtracted (US-VE-01 AC2).
 */
record Tare(UUID containerId, int containerCount, int gramsEach) {

    /** More containers than fit on the scale at once is a typing error. */
    static final int MAX_CONTAINER_COUNT = 99;

    static final String COUNT_WITHOUT_CONTAINER = "A number of containers needs a container";

    Tare {
        if (containerId == null) {
            if (containerCount != 0 || gramsEach != 0) {
                throw new InvalidValueException(COUNT_WITHOUT_CONTAINER);
            }
        } else if (containerCount < 1 || containerCount > MAX_CONTAINER_COUNT) {
            throw new InvalidValueException("The number of containers must be between 1 and " + MAX_CONTAINER_COUNT);
        } else if (gramsEach <= 0) {
            throw new InvalidValueException("A container's tare must be above 0 g");
        }
    }

    /** Nothing on the scale but the produce. */
    static Tare none() {
        return new Tare(null, 0, 0);
    }

    /** The weight of all the empty containers together. */
    int totalGrams() {
        return containerCount * gramsEach;
    }
}
