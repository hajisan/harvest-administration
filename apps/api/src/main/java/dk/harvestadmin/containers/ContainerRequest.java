package dk.harvestadmin.containers;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** A container as the administrator enters it, both when creating and when changing it. */
public record ContainerRequest(
        @Schema(requiredMode = REQUIRED, maxLength = Container.MAX_NAME_LENGTH)
                @NotBlank
                @Size(max = Container.MAX_NAME_LENGTH)
                String name,
        @Schema(requiredMode = REQUIRED) @NotNull ContainerIcon icon,
        @Schema(requiredMode = REQUIRED, description = "Empty weight in grams.", minimum = "1", maximum = "50000")
                @NotNull
                @Min(1)
                @Max(Container.MAX_TARE_GRAMS)
                Integer tareGrams,
        @Schema(description = "Leave out when the container counts as no other container.") @Valid
                ContainerCountsAs countsAs) {

    /** The domain value, or {@code null} when the container counts as no other. */
    CountsAs countsAsDomain() {
        return countsAs == null ? null : countsAs.toDomain();
    }
}
