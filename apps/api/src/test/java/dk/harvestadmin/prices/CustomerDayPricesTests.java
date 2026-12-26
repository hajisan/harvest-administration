package dk.harvestadmin.prices;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The prices a kitchen orders at (US-PR-02), without Spring or a database. Week 31 of 2030 runs
 * from Monday 29 July to Sunday 4 August.
 */
class CustomerDayPricesTests {

    private static final UUID ORGANISATION = UUID.randomUUID();
    private static final UUID SPINACH = UUID.randomUUID();
    private static final UUID KALE = UUID.randomUUID();
    private static final UUID RESTAURANT_A = UUID.randomUUID();
    private static final LocalDate MONDAY = LocalDate.of(2030, 7, 29);
    private static final LocalDate WEDNESDAY = LocalDate.of(2030, 7, 31);
    private static final LocalDate THURSDAY = LocalDate.of(2030, 8, 1);
    private static final LocalDate SATURDAY = LocalDate.of(2030, 8, 3);
    private static final LocalDate SUNDAY = LocalDate.of(2030, 8, 4);
    private static final LocalDate NEXT_MONDAY = LocalDate.of(2030, 8, 5);

    /** AC1: the customer's own price wins over the price for every customer. */
    @Test
    void customersOwnPriceWinsOnItsDays() {
        CustomerDayPrices prices = new CustomerDayPrices(
                List.of(own(SPINACH, MONDAY, SUNDAY, "120")), List.of(standard(SPINACH, MONDAY, null, "100")));

        assertThat(prices.pricePerKgOn(SPINACH, WEDNESDAY)).contains(new BigDecimal("120.00"));
        assertThat(prices.pricePerKgOn(SPINACH, NEXT_MONDAY)).contains(new BigDecimal("100.00"));
    }

    /** AC1: without an own price the customer pays the price for every customer. */
    @Test
    void defaultPriceAppliesWithoutAnOwnPrice() {
        CustomerDayPrices prices = new CustomerDayPrices(List.of(), List.of(standard(SPINACH, MONDAY, null, "100")));

        assertThat(prices.pricePerKgOn(SPINACH, SATURDAY)).contains(new BigDecimal("100.00"));
    }

    /** No price is no price, never 0 kr. */
    @Test
    void aCropWithoutAPriceHasNone() {
        CustomerDayPrices prices = new CustomerDayPrices(List.of(), List.of(standard(SPINACH, MONDAY, null, "100")));

        assertThat(prices.pricePerKgOn(KALE, WEDNESDAY)).isEmpty();
        assertThat(prices.pricePerKgOn(SPINACH, MONDAY.minusDays(1))).isEmpty();
    }

    /** AC1: when the price changes during the week, the days from the change have the new price. */
    @Test
    void theDaysFromAChangeDuringTheWeekHaveTheNewPrice() {
        CustomerDayPrices prices = new CustomerDayPrices(
                List.of(own(KALE, THURSDAY, null, "95")),
                List.of(standard(SPINACH, MONDAY, WEDNESDAY, "100"), standard(SPINACH, THURSDAY, null, "110"),
                        standard(KALE, MONDAY, null, "80")));

        assertThat(prices.pricePerKgOn(SPINACH, WEDNESDAY)).contains(new BigDecimal("100.00"));
        assertThat(prices.pricePerKgOn(SPINACH, THURSDAY)).contains(new BigDecimal("110.00"));
        assertThat(prices.pricePerKgOn(KALE, WEDNESDAY)).contains(new BigDecimal("80.00"));
        assertThat(prices.pricePerKgOn(KALE, THURSDAY)).contains(new BigDecimal("95.00"));
    }

    /** The same rule as priceFor: each day is chosen with ValidPrice.choose. */
    @Test
    void everyDayIsChosenWithTheSameRuleAsPriceFor() {
        CustomerPrice ownPrice = own(SPINACH, WEDNESDAY, THURSDAY, "120");
        CropPrice defaultPrice = standard(SPINACH, MONDAY, null, "100");
        CustomerDayPrices prices = new CustomerDayPrices(List.of(ownPrice), List.of(defaultPrice));

        for (LocalDate day = MONDAY; !day.isAfter(SATURDAY); day = day.plusDays(1)) {
            Optional<BigDecimal> own = ownPrice.covers(day) ? Optional.of(ownPrice.getPricePerKg()) : Optional.empty();
            Optional<BigDecimal> standard =
                    defaultPrice.covers(day) ? Optional.of(defaultPrice.getPricePerKg()) : Optional.empty();

            assertThat(prices.pricePerKgOn(SPINACH, day))
                    .as(day.toString())
                    .isEqualTo(ValidPrice.choose(own, standard).map(ValidPrice::pricePerKg));
        }
    }

    private static CustomerPrice own(UUID cropId, LocalDate from, LocalDate to, String price) {
        return new CustomerPrice(ORGANISATION, cropId, RESTAURANT_A, from, to, new BigDecimal(price));
    }

    private static CropPrice standard(UUID cropId, LocalDate from, LocalDate to, String price) {
        return new CropPrice(ORGANISATION, cropId, from, to, new BigDecimal(price));
    }
}
