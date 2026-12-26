package dk.harvestadmin.weighing;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

/** A crop's weighings missing a price, the oldest first (US-VE-03 AC1). */
public record MissingPriceCropResponse(
        @Schema(requiredMode = REQUIRED) UUID cropId,
        @Schema(requiredMode = REQUIRED) List<MissingPriceWeighingResponse> weighings) {

    static MissingPriceCropResponse from(MissingPriceCrop crop) {
        return new MissingPriceCropResponse(
                crop.cropId(),
                crop.weighings().stream()
                        .map(weighing -> new MissingPriceWeighingResponse(
                                weighing.getId(),
                                weighing.getCustomerId(),
                                weighing.getWeighedOn(),
                                weighing.getNetGrams()))
                        .toList());
    }
}
