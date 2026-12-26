package dk.harvestadmin.prices;

import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * The default price per kg for a crop in a period, valid for every customer that has no price of
 * its own then (US-PR-01, D2 in docs/design/data-model.md). The periods of one crop do not overlap.
 */
@Entity
@Table(name = "crop_price")
public class CropPrice extends PricePeriod {

    protected CropPrice() {
        // For JPA.
    }

    CropPrice(UUID organisationId, UUID cropId, LocalDate validFrom, LocalDate validTo, BigDecimal pricePerKg) {
        super(organisationId, cropId, validFrom, validTo, pricePerKg);
    }
}
