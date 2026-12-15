package dk.harvestadmin.overview;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;

/** Weighings in a period added up. */
public record TotalsResponse(
        @Schema(requiredMode = REQUIRED, example = "12") int weighings,
        @Schema(requiredMode = REQUIRED, description = "Net weight in grams, also of weighings without a price.",
                        example = "12400")
                long netGrams,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "The weighings' amounts in kr., each rounded to øre before they are added up."
                                + " A weighing missing a price or marked free counts 0 kr.",
                        example = "1480.00")
                BigDecimal amount,
        @Schema(requiredMode = REQUIRED, description = "Weighings missing a price.", example = "1")
                int missingPriceWeighings,
        @Schema(requiredMode = REQUIRED, description = "Net grams of the weighings missing a price.", example = "1300")
                long missingPriceGrams) {

    static TotalsResponse from(Totals totals) {
        return new TotalsResponse(
                totals.weighings(),
                totals.netGrams(),
                totals.amount(),
                totals.missingPriceWeighings(),
                totals.missingPriceGrams());
    }
}
