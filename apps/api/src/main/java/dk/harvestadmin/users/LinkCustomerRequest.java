package dk.harvestadmin.users;

import java.util.UUID;

/** The customer a {@code KITCHEN} user orders for. {@code null} removes the link. */
public record LinkCustomerRequest(UUID customerId) {}
