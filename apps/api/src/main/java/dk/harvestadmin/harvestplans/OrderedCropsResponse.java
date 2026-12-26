package dk.harvestadmin.harvestplans;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

/** The crops on the week's plan that kitchens have ordered (US-HL-04). */
public record OrderedCropsResponse(@Schema(requiredMode = REQUIRED) List<UUID> cropIds) {}
