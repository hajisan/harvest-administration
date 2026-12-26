package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;

/** One of the week's order days, Monday to Saturday. */
public record OrderDayResponse(
        @Schema(requiredMode = REQUIRED) LocalDate date,
        @Schema(requiredMode = REQUIRED, description = "The kitchens can still order, change and cancel for the day.")
                boolean open) {

    static OrderDayResponse from(OrderService.OrderDay day) {
        return new OrderDayResponse(day.date(), day.open());
    }
}
