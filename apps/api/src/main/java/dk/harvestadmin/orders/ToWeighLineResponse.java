package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import dk.harvestadmin.weighing.LineWeighing;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** A harvested order line as Vejning weighs it (US-VE-04). Missing values are left out. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ToWeighLineResponse(
        @Schema(requiredMode = REQUIRED, description = "The order line.") UUID id,
        @Schema(requiredMode = REQUIRED) UUID customerId,
        @Schema(requiredMode = REQUIRED) UUID cropId,
        @Schema(requiredMode = REQUIRED) LocalDate deliveryDate,
        @Schema(requiredMode = REQUIRED, description = "The ordered number.", example = "3") int containerCount,
        @Schema(requiredMode = REQUIRED, description = "The ordered container.") UUID containerId,
        @Schema(description = "The kitchen's note. Missing when there is none.") String note,
        @Schema(requiredMode = REQUIRED) WeighingProgress.State state,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "How many of the ordered container are weighed, exact. Weighings in other"
                                + " containers are converted where the containers count as each other, the rest"
                                + " count 0.")
                WeighedCountResponse weighed,
        @Schema(requiredMode = REQUIRED, description = "Closed by the gardener with less weighed than ordered.")
                boolean closed,
        @Schema(requiredMode = REQUIRED, description = "The weighings made on the line, the oldest first.")
                List<WeighingOnLineResponse> weighings) {

    /** A weighing made on the line, for "Vejet tidligere i dag". */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record WeighingOnLineResponse(
            @Schema(requiredMode = REQUIRED) UUID id,
            @Schema(description = "The container on the scale. Missing when weighed without one.") UUID containerId,
            @Schema(requiredMode = REQUIRED, description = "0 when weighed without a container.", example = "2")
                    int containerCount,
            @Schema(requiredMode = REQUIRED, example = "2350") int netGrams,
            @Schema(requiredMode = REQUIRED, description = "When the server saved the weighing.") Instant createdAt,
            @Schema(requiredMode = REQUIRED, description = "When the weighing was made on the device.")
                    Instant registeredAt) {

        static WeighingOnLineResponse from(LineWeighing weighing) {
            return new WeighingOnLineResponse(
                    weighing.id(),
                    weighing.containerId(),
                    weighing.containerCount(),
                    weighing.netGrams(),
                    weighing.createdAt(),
                    weighing.registeredAt());
        }
    }

    static ToWeighLineResponse from(TodaysHarvestService.WeighLine weighLine) {
        OrderLine line = weighLine.line();
        return new ToWeighLineResponse(
                line.getId(),
                line.getCustomerId(),
                weighLine.harvestLine().planned().cropId(),
                line.getDeliveryDate(),
                line.getContainerCount(),
                line.getContainerId(),
                line.getNote(),
                weighLine.progress().state(),
                WeighedCountResponse.from(weighLine.progress().weighed()),
                line.isClosed(),
                weighLine.weighings().stream().map(WeighingOnLineResponse::from).toList());
    }
}
