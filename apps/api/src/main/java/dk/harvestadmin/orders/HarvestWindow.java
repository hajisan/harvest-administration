package dk.harvestadmin.orders;

import java.time.LocalDate;

/**
 * The order lines the gardener can mark harvested or not harvested, weigh and close: those for today
 * and yesterday (decided on US-DH-01). Yesterday is allowed for the same reason as for weighings: a mark made on
 * the device before midnight may reach the server after it. A weighing that waited on the device
 * counts "today" from when it was made there (US-OF-02). The rule is kept here only.
 */
final class HarvestWindow {

    static final String DAY_NOT_ALLOWED =
            "Only lines for today or yesterday can be marked harvested, weighed or closed";

    private HarvestWindow() {}

    /** Whether a line delivered on the day can be marked on the given today. */
    static boolean canMark(LocalDate deliveryDate, LocalDate today) {
        return deliveryDate.equals(today) || deliveryDate.equals(today.minusDays(1));
    }
}
