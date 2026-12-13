package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import dk.harvestadmin.containers.Fraction;
import io.swagger.v3.oas.annotations.media.Schema;

/** An exact number of the plan's container, e.g. 3/2 for 1½. Below zero, more is ordered than planned. */
public record QuantityLeftResponse(
        @Schema(requiredMode = REQUIRED, example = "3") long numerator,
        @Schema(requiredMode = REQUIRED, description = "Always above 0. The fraction is reduced.", example = "2")
                long denominator) {

    static QuantityLeftResponse from(Fraction fraction) {
        return new QuantityLeftResponse(fraction.numerator(), fraction.denominator());
    }
}
