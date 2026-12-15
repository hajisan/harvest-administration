package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import dk.harvestadmin.harvestplans.HarvestPlanItemStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** One kitchen's order line as the gardener harvests it. Missing values are left out. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TodaysHarvestLineResponse(
        @Schema(requiredMode = REQUIRED, description = "The order line.") UUID id,
        @Schema(requiredMode = REQUIRED) UUID customerId,
        @Schema(requiredMode = REQUIRED) UUID cropId,
        @Schema(requiredMode = REQUIRED) LocalDate deliveryDate,
        @Schema(requiredMode = REQUIRED, example = "2") int containerCount,
        @Schema(requiredMode = REQUIRED) UUID containerId,
        @Schema(description = "The kitchen's note. Missing when there is none.") String note,
        @Schema(requiredMode = REQUIRED, description = "The crop's status on the week's harvest plan.")
                HarvestPlanItemStatus planStatus,
        @Schema(requiredMode = REQUIRED) boolean harvested,
        @Schema(description = "When the line was marked harvested. Missing when it is not.") Instant harvestedAt) {

    static TodaysHarvestLineResponse from(TodaysHarvestService.HarvestLine harvestLine) {
        OrderLine line = harvestLine.line();
        return new TodaysHarvestLineResponse(
                line.getId(),
                line.getCustomerId(),
                harvestLine.planned().cropId(),
                line.getDeliveryDate(),
                line.getContainerCount(),
                line.getContainerId(),
                line.getNote(),
                harvestLine.planned().status(),
                line.isHarvested(),
                line.getHarvestedAt());
    }
}
