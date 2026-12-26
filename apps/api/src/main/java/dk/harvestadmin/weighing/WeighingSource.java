package dk.harvestadmin.weighing;

/**
 * Where a weighing comes from: registered at the scale in Vejning, or read from the farm's
 * spreadsheet by the import (US-IM-01).
 */
public enum WeighingSource {
    SCALE,
    SPREADSHEET
}
