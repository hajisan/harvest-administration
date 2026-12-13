package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * The order page's week: the days and whether each is open, the plan's crops with both kitchens'
 * lines, and what has been delivered to the kitchen's customer so far. The server decides what is
 * open, so every device agrees.
 */
public record OrderWeekResponse(
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 year of the week.") int isoYear,
        @Schema(requiredMode = REQUIRED, description = "ISO 8601 week.") int isoWeek,
        @Schema(requiredMode = REQUIRED, description = "The week is over: nothing can be ordered or changed.")
                boolean closed,
        @Schema(requiredMode = REQUIRED, description = "The week has a harvest plan to order from.") boolean hasPlan,
        @Schema(requiredMode = REQUIRED, description = "The customer the kitchen orders for.") UUID customerId,
        @Schema(requiredMode = REQUIRED, description = "Monday to Saturday.") List<OrderDayResponse> days,
        @Schema(requiredMode = REQUIRED, description = "The plan's crops. Empty when the week has no plan.")
                List<OrderCropResponse> crops,
        @Schema(requiredMode = REQUIRED,
                        description = "The week's weighings for the customer in kr. excluding VAT, so far.",
                        example = "374.60")
                BigDecimal deliveredSoFar) {

    static OrderWeekResponse from(int isoYear, int isoWeek, OrderService.OrderWeek week) {
        return new OrderWeekResponse(
                isoYear,
                isoWeek,
                week.week().closed(),
                week.week().hasPlan(),
                week.customerId(),
                week.days().stream().map(OrderDayResponse::from).toList(),
                week.rows().stream().map(OrderCropResponse::from).toList(),
                week.deliveredSoFar());
    }
}
