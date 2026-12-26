package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/** Several crops to add to the week's plan at once (US-HL-07). */
public record AddHarvestPlanItemsRequest(
        @Schema(requiredMode = REQUIRED, description = "Each crop once.")
                @NotEmpty
                @Size(max = MAX_ITEMS)
                List<@NotNull @Valid AddHarvestPlanItemRequest> items) {

    /** Well above the number of crops a farm grows, so only a wrong request meets it. */
    static final int MAX_ITEMS = 500;

    List<HarvestPlanService.NewItem> newItems() {
        return items.stream()
                .map(item -> new HarvestPlanService.NewItem(item.cropId(), item.details()))
                .toList();
    }
}
