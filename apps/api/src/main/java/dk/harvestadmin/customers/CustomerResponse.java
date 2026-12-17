package dk.harvestadmin.customers;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

/** A customer as every role in the organisation sees it. */
public record CustomerResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED) String name,
        @Schema(requiredMode = REQUIRED, description = "Gets a monthly statement to invoice from.") boolean invoiced,
        @Schema(requiredMode = REQUIRED, description = "Can be charged a delivery fee (US-PR-07).")
                boolean deliveryFeeApplies,
        @Schema(requiredMode = REQUIRED, description = "No longer delivered to. Hidden from choices.")
                boolean archived,
        @Schema(requiredMode = REQUIRED, description = "The colour of the customer's tag, unique among active customers.")
                TagColour tagColour) {

    static CustomerResponse from(Customer customer) {
        return new CustomerResponse(
                customer.getId(),
                customer.getName(),
                customer.isInvoiced(),
                customer.isDeliveryFeeApplies(),
                customer.isArchived(),
                customer.getTagColour());
    }
}
