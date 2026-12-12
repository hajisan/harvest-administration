package dk.harvestadmin.crops;

import java.util.Set;
import java.util.UUID;

/**
 * A crop as another feature chooses it, e.g. on the harvest plan: whether it can still be chosen,
 * and the only containers it can be chosen in (docs/design/data-model.md, D5). Other features get
 * this instead of the entity (ADR-0009).
 */
public record CropChoice(UUID id, boolean archived, Set<UUID> containerIds) {

    public CropChoice {
        containerIds = Set.copyOf(containerIds);
    }

    static CropChoice of(Crop crop) {
        return new CropChoice(crop.getId(), crop.isArchived(), crop.getContainerIds());
    }
}
