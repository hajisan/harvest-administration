package dk.harvestadmin.prices;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * One customer's own price per kg for a crop in a period (US-PR-03, D2 in
 * docs/design/data-model.md). Where it is valid, it wins over the default price for that customer,
 * and the other customers keep the default price. The periods of one crop and customer do not
 * overlap, but a customer price may overlap the default price.
 */
@Entity
@Table(name = "customer_price")
public class CustomerPrice extends PricePeriod {

    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;

    protected CustomerPrice() {
        // For JPA.
    }

    CustomerPrice(
            UUID organisationId,
            UUID cropId,
            UUID customerId,
            LocalDate validFrom,
            LocalDate validTo,
            BigDecimal pricePerKg) {
        super(organisationId, cropId, validFrom, validTo, pricePerKg);
        this.customerId = customerId;
    }

    public UUID getCustomerId() {
        return customerId;
    }
}
