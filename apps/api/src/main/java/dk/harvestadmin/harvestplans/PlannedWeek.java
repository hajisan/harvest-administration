package dk.harvestadmin.harvestplans;

import java.time.LocalDate;
import java.util.List;

/**
 * An ISO week as the kitchens order in it (US-BE-01): its Monday, whether it is over, whether it has
 * a harvest plan, and the plan's crops. A week without a plan has no crops.
 */
public record PlannedWeek(LocalDate monday, boolean closed, boolean hasPlan, List<PlannedCrop> crops) {

    public PlannedWeek {
        crops = List.copyOf(crops);
    }
}
