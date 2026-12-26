package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

/** One kitchen's order for a crop on a day. The note is left out when there is none. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record OrderLineResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED, description = "The kitchen's customer.") UUID customerId,
        @Schema(requiredMode = REQUIRED) LocalDate deliveryDate,
        @Schema(requiredMode = REQUIRED, example = "2") int containerCount,
        @Schema(requiredMode = REQUIRED) UUID containerId,
        @Schema(description = "Missing when there is none.") String note) {

    static OrderLineResponse from(OrderLine line) {
        return new OrderLineResponse(
                line.getId(),
                line.getCustomerId(),
                line.getDeliveryDate(),
                line.getContainerCount(),
                line.getContainerId(),
                line.getNote());
    }
}
