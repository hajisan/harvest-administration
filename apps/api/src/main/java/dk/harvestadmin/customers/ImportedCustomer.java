package dk.harvestadmin.customers;

import java.util.UUID;

/** A customer the spreadsheet import found or created (US-IM-01). */
public record ImportedCustomer(UUID id, boolean created) {}
