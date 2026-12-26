package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;

/** The kitchen's own price per kg for a crop on one delivery day. The price is left out when there is none. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record OrderDayPriceResponse(
        @Schema(requiredMode = REQUIRED, description = "The delivery day, Monday to Saturday.") LocalDate date,
        @Schema(description = "The kitchen's customer's own price, else the price for every customer. Missing when"
                        + " the crop has no price on the day.",
                        example = "38.50")
                BigDecimal pricePerKg) {

    static OrderDayPriceResponse from(OrderService.DayPrice price) {
        return new OrderDayPriceResponse(price.day(), price.pricePerKg());
    }
}
