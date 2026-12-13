package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import dk.harvestadmin.harvestplans.HarvestPlanItemStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * A crop on the week's plan as the order page shows it: a row of the week grid with both kitchens'
 * lines. Optional fields are left out when the crop has none.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record OrderCropResponse(
        @Schema(requiredMode = REQUIRED, description = "The crop's item on the harvest plan.") UUID itemId,
        @Schema(requiredMode = REQUIRED) UUID cropId,
        @Schema(requiredMode = REQUIRED) HarvestPlanItemStatus status,
        @Schema(description = "The gardeners' note to the kitchens. Missing when there is none.") String note,
        @Schema(description = "The plan's number of containers. Missing when the plan has no quantity for the crop.",
                        example = "8")
                Integer planContainerCount,
        @Schema(description = "The plan's container. Missing when the plan has no quantity for the crop.")
                UUID planContainerId,
        @Schema(description = "The default price per kg on the week's Monday. Missing when the crop has none.",
                        example = "38.50")
                BigDecimal pricePerKg,
        @Schema(description = "Left to order in the plan's container for both kitchens together. Below zero when"
                        + " more is ordered than planned. Missing when the plan has no quantity.")
                QuantityLeftResponse left,
        @Schema(requiredMode = REQUIRED,
                        description = "New lines can be added and lines changed. Own lines can always be cancelled on an"
                                + " open day.")
                boolean orderable,
        @Schema(requiredMode = REQUIRED, description = "Both kitchens' lines in the week, in the order they were made.")
                List<OrderLineResponse> lines) {

    static OrderCropResponse from(OrderService.OrderRow row) {
        return new OrderCropResponse(
                row.crop().itemId(),
                row.crop().cropId(),
                row.crop().status(),
                row.crop().note(),
                row.crop().hasQuantity() ? row.crop().containerCount() : null,
                row.crop().hasQuantity() ? row.crop().containerId() : null,
                row.pricePerKg(),
                row.left().map(QuantityLeftResponse::from).orElse(null),
                row.orderable(),
                row.lines().stream().map(OrderLineResponse::from).toList());
    }
}
