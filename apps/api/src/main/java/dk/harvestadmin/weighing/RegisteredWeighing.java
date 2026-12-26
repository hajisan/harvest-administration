package dk.harvestadmin.weighing;

/**
 * A weighing registered at the scale, and whether it was registered before with the same key and
 * is answered again instead of saved twice (US-OF-01).
 */
public record RegisteredWeighing(WeighingResponse weighing, boolean repeated) {}
