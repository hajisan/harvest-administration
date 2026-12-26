package dk.harvestadmin.deliveryfees;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

/** A delivery fee that is set: the customer and the day. The amount is only on the statement. */
public record DeliveryFeeResponse(
        @Schema(requiredMode = REQUIRED) UUID customerId, @Schema(requiredMode = REQUIRED) LocalDate deliveredOn) {

    static DeliveryFeeResponse from(DeliveryFee fee) {
        return new DeliveryFeeResponse(fee.getCustomerId(), fee.getDeliveredOn());
    }
}
