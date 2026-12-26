package dk.harvestadmin.weighing;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** A registered weighing. The container and the price are left out when it has none. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record WeighingResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED) UUID cropId,
        @Schema(requiredMode = REQUIRED) UUID customerId,
        @Schema(requiredMode = REQUIRED) LocalDate weighedOn,
        @Schema(description = "The container on the scale. Missing when weighed without one.") UUID containerId,
        @Schema(requiredMode = REQUIRED, description = "0 when weighed without a container.", example = "3")
                int containerCount,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "The tare of one container when weighed. Later changes to the container do"
                                + " not change it.",
                        example = "130")
                int tareGramsEach,
        @Schema(requiredMode = REQUIRED, example = "1390") int grossGrams,
        @Schema(requiredMode = REQUIRED, description = "Gross minus tare. What is invoiced.", example = "1000")
                int netGrams,
        @Schema(
                        description = "The price per kg valid on the day when weighed. Missing when the weighing is"
                                + " missing a price.",
                        example = "38.00")
                BigDecimal pricePerKg,
        @Schema(requiredMode = REQUIRED) PriceStatus priceStatus,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "Net weight in kg times the price per kg, rounded to øre. 0 when the price is"
                                + " missing or the weighing is free.",
                        example = "38.00")
                BigDecimal amount,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "When the server saved the weighing.")
                Instant createdAt,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "When the weighing was made on the device. Earlier than createdAt when it"
                                + " waited for a connection.")
                Instant registeredAt,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "True when a correction cannot change the crop or the customer: the weighing"
                                + " was made on an order line or imported from the spreadsheet.")
                boolean cropAndCustomerFixed) {

    static WeighingResponse from(Weighing weighing) {
        return new WeighingResponse(
                weighing.getId(),
                weighing.getCropId(),
                weighing.getCustomerId(),
                weighing.getWeighedOn(),
                weighing.getContainerId(),
                weighing.getContainerCount(),
                weighing.getTareGramsEach(),
                weighing.getGrossGrams(),
                weighing.getNetGrams(),
                weighing.getPricePerKg(),
                weighing.getPriceStatus(),
                weighing.amount(),
                weighing.getCreatedAt(),
                weighing.getRegisteredAt(),
                weighing.cropAndCustomerFixed());
    }
}
