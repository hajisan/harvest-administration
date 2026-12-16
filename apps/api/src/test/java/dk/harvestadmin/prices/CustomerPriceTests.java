package dk.harvestadmin.prices;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/** Business rules of a customer price (US-PR-03), without Spring or a database. */
class CustomerPriceTests {

    private static final UUID ORGANISATION = UUID.randomUUID();
    private static final UUID SPINACH = UUID.randomUUID();
    private static final UUID RESTAURANT_B = UUID.randomUUID();
    private static final LocalDate WEEK_20 = LocalDate.of(2026, 5, 11);
    private static final LocalDate WEEK_25_SUNDAY = LocalDate.of(2026, 6, 21);
    private static final LocalDate WEEK_30 = LocalDate.of(2026, 7, 20);

    /** BR-03 and AC1: the customer's own price wins, the other customers keep the default price. */
    @Nested
    class WhichPriceApplies {

        @Test
        void customerPriceWinsOverTheDefaultPrice() {
            assertThat(ValidPrice.choose(Optional.of(new BigDecimal("120")), Optional.of(new BigDecimal("100"))))
                    .contains(new ValidPrice(new BigDecimal("120"), ValidPrice.Source.CUSTOMER));
        }

        @Test
        void defaultPriceAppliesWithoutACustomerPrice() {
            Optional<ValidPrice> valid = ValidPrice.choose(Optional.empty(), Optional.of(new BigDecimal("100")));

            assertThat(valid).contains(new ValidPrice(new BigDecimal("100"), ValidPrice.Source.DEFAULT));
            assertThat(valid.orElseThrow().isDefault()).isTrue();
        }

        @Test
        void customerPriceAppliesWithoutADefaultPrice() {
            assertThat(ValidPrice.choose(Optional.of(new BigDecimal("120")), Optional.empty()))
                    .contains(new ValidPrice(new BigDecimal("120"), ValidPrice.Source.CUSTOMER));
        }

        @Test
        void noPriceWithoutEither() {
            assertThat(ValidPrice.choose(Optional.empty(), Optional.empty())).isEmpty();
        }
    }

    /** A customer price may end in a week of its own, up to and including its Sunday. */
    @Nested
    class LastWeek {

        @Test
        void lastWeekEndsOnItsSunday() {
            assertThat(PricePeriod.lastDayOfWeek(2026, 25)).isEqualTo(WEEK_25_SUNDAY);
        }

        @Test
        void week53IsRejectedInAYearWith52Weeks() {
            assertThatThrownBy(() -> PricePeriod.lastDayOfWeek(2027, 53)).isInstanceOf(InvalidValueException.class);
        }

        @Test
        void priceWithALastWeekCoversItsSundayButNotTheMondayAfter() {
            CustomerPrice price = price(WEEK_20, WEEK_25_SUNDAY, "120");

            assertThat(price.covers(WEEK_25_SUNDAY)).isTrue();
            assertThat(price.covers(WEEK_25_SUNDAY.plusDays(1))).isFalse();
        }

        @Test
        void lastWeekBeforeTheFirstIsRejected() {
            assertThatThrownBy(() -> price(WEEK_30, WEEK_25_SUNDAY, "120")).isInstanceOf(InvalidValueException.class);
        }
    }

    /** AC3: the chain of periods from US-PR-01, per crop and customer. */
    @Nested
    class ChainPerCustomer {

        @Test
        void newPriceEndsTheCustomersPriceValidOnItsFirstDay() {
            CustomerPrice week20 = price(WEEK_20, null, "120");
            PriceChain<CustomerPrice> chain = new PriceChain<>(List.of(week20));

            assertThat(chain.endedBy(WEEK_30)).containsSame(week20);
            assertThat(chain.lastDayOfNewPrice(WEEK_30)).isEmpty();
        }

        @Test
        void priceThatEndedBeforeTheNewOneIsNotEnded() {
            PriceChain<CustomerPrice> chain = new PriceChain<>(List.of(price(WEEK_20, WEEK_25_SUNDAY, "120")));

            assertThat(chain.endedBy(WEEK_30)).isEmpty();
        }

        @Test
        void deletedPriceIsTakenOverByThePriceThatEndedTheDayBefore() {
            CustomerPrice week20 = price(WEEK_20, WEEK_30.minusDays(1), "120");
            CustomerPrice week30 = price(WEEK_30, null, "130");

            assertThat(new PriceChain<>(List.of(week30, week20)).before(week30)).containsSame(week20);
        }
    }

    private static CustomerPrice price(LocalDate from, LocalDate to, String pricePerKg) {
        return new CustomerPrice(ORGANISATION, SPINACH, RESTAURANT_B, from, to, new BigDecimal(pricePerKg));
    }
}
