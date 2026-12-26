package dk.harvestadmin.weighing;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * One customer's weighings of one crop at one price in a period (US-MO-01): how many, their net
 * grams and their amount, each weighing rounded to øre before they are added up (BR-06).
 * {@code pricePerKg} is null for weighings marked free or missing a price, which count 0 kr.
 */
public record StatementLineTotal(
        UUID cropId, PriceStatus priceStatus, BigDecimal pricePerKg, int weighings, long netGrams, BigDecimal amount) {}
