package dk.harvestadmin.weighing;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * A weighing with its registration and every change after it, in order, and the names of the users
 * who made them (US-VE-02 AC3).
 */
record WeighingHistory(Weighing weighing, List<WeighingChange> changes, Map<UUID, String> names) {}
