package dk.harvestadmin.containers;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.UUID;

/** In the API: the container this one counts as a fraction of, e.g. "Half crate" as 0.5 "Crate". */
@Schema(description = "The container this one counts as a fraction of (US-BE-01 AC14).")
public record ContainerCountsAs(
        @Schema(requiredMode = REQUIRED, description = "Another container in the organisation that counts as none.")
                @NotNull
                UUID containerId,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "How many of that container this one counts as. Above 0, at most 3 decimals.",
                        example = "0.5")
                @NotNull
                @DecimalMin(value = "0", inclusive = false)
                @DecimalMax("99.999")
                @Digits(integer = CountsAs.MAX_INTEGER_DIGITS, fraction = CountsAs.MAX_DECIMALS)
                BigDecimal fraction) {

    CountsAs toDomain() {
        return new CountsAs(containerId, fraction);
    }

    static ContainerCountsAs from(CountsAs countsAs) {
        return new ContainerCountsAs(countsAs.containerId(), countsAs.fraction());
    }
}
