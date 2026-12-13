package dk.harvestadmin.orders;

import java.util.UUID;

/** A number of one container, e.g. 2 × "Crate" (D5 in docs/design/data-model.md). */
record Quantity(int containerCount, UUID containerId) {}
