package dk.harvestadmin.containers;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/**
 * In the API: the container this one counts as a fraction of, e.g. "Half crate" as 1/2 "Crate".
 * The fraction is exact, as numerator and denominator.
 */
@Schema(description = "The container this one counts as a fraction of (US-BE-01 AC14).")
public record ContainerCountsAs(
        @Schema(requiredMode = REQUIRED, description = "Another container in the organisation that counts as none.")
                @NotNull
                UUID containerId,
        @Schema(requiredMode = REQUIRED, description = "Numerator of the fraction, e.g. 1 in 1/3.", example = "1")
                @NotNull
                @Min(CountsAs.MIN_TERM)
                @Max(CountsAs.MAX_TERM)
                Integer numerator,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "Denominator of the fraction, e.g. 3 in 1/3. Stored reduced: 2/4 becomes 1/2.",
                        example = "3")
                @NotNull
                @Min(CountsAs.MIN_TERM)
                @Max(CountsAs.MAX_TERM)
                Integer denominator) {

    CountsAs toDomain() {
        return CountsAs.of(containerId, numerator, denominator);
    }

    static ContainerCountsAs from(CountsAs countsAs) {
        return new ContainerCountsAs(
                countsAs.containerId(),
                Math.toIntExact(countsAs.fraction().numerator()),
                Math.toIntExact(countsAs.fraction().denominator()));
    }
}
