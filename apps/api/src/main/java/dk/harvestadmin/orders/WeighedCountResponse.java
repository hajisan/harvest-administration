package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import dk.harvestadmin.containers.Fraction;
import io.swagger.v3.oas.annotations.media.Schema;

/** An exact number of the ordered container that is weighed, e.g. 1/2 for half a crate. */
public record WeighedCountResponse(
        @Schema(requiredMode = REQUIRED, example = "2") long numerator,
        @Schema(requiredMode = REQUIRED, description = "Always above 0. The fraction is reduced.", example = "1")
                long denominator) {

    static WeighedCountResponse from(Fraction fraction) {
        return new WeighedCountResponse(fraction.numerator(), fraction.denominator());
    }
}
