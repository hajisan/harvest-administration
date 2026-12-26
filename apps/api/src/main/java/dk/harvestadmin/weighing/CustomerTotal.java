package dk.harvestadmin.weighing;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * The weighings of one customer in a period: how many, their net grams and their amount, each
 * weighing rounded to øre before they are added up (BR-06). Weighings without a price count 0 kr.
 */
public record CustomerTotal(UUID customerId, int weighings, long netGrams, BigDecimal amount) {}
