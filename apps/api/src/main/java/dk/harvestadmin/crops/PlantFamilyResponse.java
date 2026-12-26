package dk.harvestadmin.crops;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

/** A plant family as every role in the organisation sees it. */
public record PlantFamilyResponse(@Schema(requiredMode = REQUIRED) UUID id, @Schema(requiredMode = REQUIRED) String name) {

    static PlantFamilyResponse from(PlantFamily value) {
        return new PlantFamilyResponse(value.getId(), value.getName());
    }
}
