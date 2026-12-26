package dk.harvestadmin.crops;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

/** A crop as every role in the organisation sees it. Optional values are left out when missing. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record CropResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED) String name,
        String variety,
        @Schema(requiredMode = REQUIRED) UUID categoryId,
        UUID plantFamilyId,
        Integer expectedFromWeek,
        Integer expectedToWeek,
        @Schema(requiredMode = REQUIRED, description = "The only containers the crop can be chosen in.")
                List<UUID> containerIds,
        @Schema(requiredMode = REQUIRED, description = "No longer grown. Hidden from choices.") boolean archived) {

    static CropResponse from(Crop crop) {
        return new CropResponse(
                crop.getId(),
                crop.getName(),
                crop.getVariety(),
                crop.getCategoryId(),
                crop.getPlantFamilyId(),
                crop.getExpectedFromWeek(),
                crop.getExpectedToWeek(),
                crop.getContainerIds().stream().sorted().toList(),
                crop.isArchived());
    }
}
