package dk.harvestadmin.weighing;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * A crop's weighings that are missing a price, the oldest first. They are shown together because
 * one price from a week covers all of the crop's weighings from that week on (US-VE-03 AC1).
 */
record MissingPriceCrop(UUID cropId, List<Weighing> weighings) {

    /** Groups the weighings by crop, the crop with the oldest weighing first, keeping their order. */
    static List<MissingPriceCrop> groupByCrop(List<Weighing> oldestFirst) {
        Map<UUID, List<Weighing>> byCrop = new LinkedHashMap<>();
        for (Weighing weighing : oldestFirst) {
            byCrop.computeIfAbsent(weighing.getCropId(), crop -> new ArrayList<>()).add(weighing);
        }
        return byCrop.entrySet().stream()
                .map(entry -> new MissingPriceCrop(entry.getKey(), List.copyOf(entry.getValue())))
                .toList();
    }
}
