package dk.harvestadmin.customers;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** A customer as the administrator enters it, both when creating and when changing it. */
public record CustomerRequest(
        @Schema(requiredMode = REQUIRED, maxLength = Customer.MAX_NAME_LENGTH, example = "Restaurant A")
                @NotBlank
                @Size(max = Customer.MAX_NAME_LENGTH)
                String name,
        @Schema(requiredMode = REQUIRED, description = "Gets a monthly statement to invoice from.")
                @NotNull
                Boolean invoiced,
        @Schema(
                        description = "Can be charged a delivery fee (US-PR-07): Vejning shows the switch for it,"
                                + " and the monthly statement its delivery days. Only has an effect for an invoiced"
                                + " customer. Without it, a new customer cannot and a changed one keeps its own.")
                Boolean deliveryFeeApplies,
        @Schema(
                        description = "The tag's colour, which no other active customer may have. Without it, a new "
                                + "customer gets the first free colour and a changed one keeps its own.")
                TagColour tagColour) {}
