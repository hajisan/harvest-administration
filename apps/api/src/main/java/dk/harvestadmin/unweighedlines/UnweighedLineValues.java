package dk.harvestadmin.unweighedlines;

import java.math.BigDecimal;
import java.util.UUID;

/** What a line without a weighing says and what can be changed on it: who, what, how many and at what price. */
record UnweighedLineValues(UUID customerId, String description, Integer quantity, BigDecimal unitPrice) {}
