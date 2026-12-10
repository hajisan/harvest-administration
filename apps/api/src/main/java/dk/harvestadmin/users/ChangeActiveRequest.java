package dk.harvestadmin.users;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

/** Deactivates ({@code false}) or reactivates ({@code true}) a user. */
public record ChangeActiveRequest(@Schema(requiredMode = REQUIRED) @NotNull Boolean active) {}
