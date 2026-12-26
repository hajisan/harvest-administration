package dk.harvestadmin.seasons;

import java.time.LocalDate;

/** The first and last day of a season in one year, both included. */
public record SeasonPeriod(LocalDate startsOn, LocalDate endsOn) {}
