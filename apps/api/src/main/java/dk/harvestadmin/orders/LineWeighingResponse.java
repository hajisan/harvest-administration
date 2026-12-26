package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import dk.harvestadmin.weighing.WeighingResponse;
import io.swagger.v3.oas.annotations.media.Schema;

/** A weighing made on an order line, and the line as it is after it. */
public record LineWeighingResponse(
        @Schema(requiredMode = REQUIRED) WeighingResponse weighing,
        @Schema(requiredMode = REQUIRED, description = "WEIGHED when the line is weighed in full.")
                ToWeighLineResponse line) {

    static LineWeighingResponse from(TodaysHarvestService.WeighedLine weighed) {
        return new LineWeighingResponse(weighed.weighing(), ToWeighLineResponse.from(weighed.line()));
    }
}
