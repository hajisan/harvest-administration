package dk.harvestadmin.crops;

import java.util.UUID;

/** A crop the spreadsheet import found or created, and whether its category was created too (US-IM-01). */
public record ImportedCrop(UUID id, boolean created, boolean categoryCreated) {}
