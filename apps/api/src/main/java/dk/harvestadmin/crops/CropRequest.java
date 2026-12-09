package dk.harvestadmin.crops;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;

/**
 * A crop as the administrator enters it, both when creating and when changing it. Plant family,
 * variety and expected weeks are optional, the weeks in pairs (docs/design/data-model.md, D8).
 */
public record CropRequest(
        @Schema(requiredMode = REQUIRED, maxLength = Crop.MAX_NAME_LENGTH, example = "Kale")
                @NotBlank
                @Size(max = Crop.MAX_NAME_LENGTH)
                String name,
        @Schema(maxLength = Crop.MAX_VARIETY_LENGTH, example = "Red Russian") @Size(max = Crop.MAX_VARIETY_LENGTH)
                String variety,
        @Schema(requiredMode = REQUIRED) @NotNull UUID categoryId,
        UUID plantFamilyId,
        @Schema(description = "ISO week the crop is expected from. Given together with expectedToWeek.")
                @Min(Crop.FIRST_WEEK)
                @Max(Crop.LAST_WEEK)
                Integer expectedFromWeek,
        @Schema(description = "ISO week the crop is expected until. May be lower than expectedFromWeek.")
                @Min(Crop.FIRST_WEEK)
                @Max(Crop.LAST_WEEK)
                Integer expectedToWeek,
        @Schema(description = "Containers the crop can be chosen in. May be empty.") List<UUID> containerIds) {

    CropDetails toDetails() {
        return new CropDetails(
                name,
                variety,
                categoryId,
                plantFamilyId,
                expectedFromWeek,
                expectedToWeek,
                containerIds == null ? null : new LinkedHashSet<>(containerIds));
    }
}
