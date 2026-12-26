package dk.harvestadmin.crops;

import java.util.Set;
import java.util.UUID;

/**
 * Everything an administrator sets on a crop, both when creating and when changing it. Optional
 * values are {@code null} (docs/design/data-model.md, D8).
 */
record CropDetails(
        String name,
        String variety,
        UUID categoryId,
        UUID plantFamilyId,
        Integer expectedFromWeek,
        Integer expectedToWeek,
        Set<UUID> containerIds) {}
