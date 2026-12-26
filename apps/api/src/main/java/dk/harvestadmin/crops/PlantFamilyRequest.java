package dk.harvestadmin.crops;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** A plant family as the administrator enters it, both when creating and when renaming it. */
public record PlantFamilyRequest(
        @Schema(requiredMode = REQUIRED, maxLength = MasterDataName.MAX_LENGTH)
                @NotBlank
                @Size(max = MasterDataName.MAX_LENGTH)
                String name) {}
