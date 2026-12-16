package dk.harvestadmin.prices;

import java.math.BigDecimal;
import java.util.Optional;

/**
 * The price per kg valid for a crop, a customer and a day, and where it comes from (US-PR-03, BR-03).
 *
 * @param source whether it is the customer's own price or the default price for every customer
 */
public record ValidPrice(BigDecimal pricePerKg, Source source) {

    /** Where a valid price comes from. */
    public enum Source {
        CUSTOMER,
        DEFAULT
    }

    /**
     * The rule in one place: the customer's own price wins where it is valid, else the default price,
     * else there is no price ("Mangler pris").
     */
    static Optional<ValidPrice> choose(Optional<BigDecimal> customerPrice, Optional<BigDecimal> defaultPrice) {
        return customerPrice
                .map(price -> new ValidPrice(price, Source.CUSTOMER))
                .or(() -> defaultPrice.map(price -> new ValidPrice(price, Source.DEFAULT)));
    }

    /** Whether the price is the default price for every customer. */
    public boolean isDefault() {
        return source == Source.DEFAULT;
    }
}
