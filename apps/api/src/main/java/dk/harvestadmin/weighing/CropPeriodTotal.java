package dk.harvestadmin.weighing;

import java.util.UUID;

/** One crop's weighings for one customer in a period (US-OV-02), added up as in {@link PeriodTotal}. */
public record CropPeriodTotal(UUID cropId, PeriodTotal total) {}
