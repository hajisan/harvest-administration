package dk.harvestadmin.weighing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** The business rules of one weighing (US-VE-01): tare, net weight, price and amount. */
class WeighingTests {

    private static final UUID DELI_TUB = UUID.randomUUID();
    private static final Tare THREE_DELI_TUBS = new Tare(DELI_TUB, 3, 130);

    @Nested
    class NetWeight {

        /** AC1. */
        @Test
        void subtractsTheTareOfEveryContainer() {
            assertThat(weighing(THREE_DELI_TUBS, 1_390, null).getNetGrams()).isEqualTo(1_000);
        }

        /** AC2. */
        @Test
        void withoutAContainerTheNetWeightIsTheGrossWeight() {
            Weighing weighing = weighing(Tare.none(), 500, null);

            assertThat(weighing.getNetGrams()).isEqualTo(500);
            assertThat(weighing.getContainerId()).isNull();
            assertThat(weighing.getContainerCount()).isZero();
            assertThat(weighing.getTareGramsEach()).isZero();
        }

        /** AC3: 3 × 130 g is 390 g of tare, so 390 g or less leaves nothing. */
        @ParameterizedTest
        @ValueSource(ints = {390, 389, 1})
        void netWeightNotAboveZeroIsRejected(int grossGrams) {
            assertThatThrownBy(() -> weighing(THREE_DELI_TUBS, grossGrams, null))
                    .isInstanceOf(InvalidValueException.class)
                    .hasMessage(Weighing.NET_NOT_ABOVE_ZERO);
        }

        @Test
        void oneGramAboveTheTareIsAccepted() {
            assertThat(weighing(THREE_DELI_TUBS, 391, null).getNetGrams()).isEqualTo(1);
        }

        @ParameterizedTest
        @ValueSource(ints = {0, -1, Weighing.MAX_GROSS_GRAMS + 1})
        void grossWeightOutOfRangeIsRejected(int grossGrams) {
            assertThatThrownBy(() -> weighing(Tare.none(), grossGrams, null)).isInstanceOf(InvalidValueException.class);
        }
    }

    @Nested
    class Containers {

        @ParameterizedTest
        @ValueSource(ints = {0, -1, Tare.MAX_CONTAINER_COUNT + 1})
        void numberOfContainersOutOfRangeIsRejected(int count) {
            assertThatThrownBy(() -> new Tare(DELI_TUB, count, 130)).isInstanceOf(InvalidValueException.class);
        }

        @Test
        void aNumberWithoutAContainerIsRejected() {
            assertThatThrownBy(() -> new Tare(null, 2, 0))
                    .isInstanceOf(InvalidValueException.class)
                    .hasMessage(Tare.COUNT_WITHOUT_CONTAINER);
        }

        @Test
        void totalTareIsTheTareOfOneTimesTheNumber() {
            assertThat(THREE_DELI_TUBS.totalGrams()).isEqualTo(390);
        }
    }

    @Nested
    class Price {

        /** AC4. */
        @Test
        void validPriceGivesAmountOfNetWeightTimesPrice() {
            Weighing weighing = weighing(THREE_DELI_TUBS, 1_390, new BigDecimal("38.00"));

            assertThat(weighing.getPriceStatus()).isEqualTo(PriceStatus.PRICED);
            assertThat(weighing.getPricePerKg()).isEqualByComparingTo("38.00");
            assertThat(weighing.amount()).isEqualTo(new BigDecimal("38.00"));
        }

        @Test
        void amountIsRoundedToOere() {
            // 1.235 kg × 12.50 kr. = 15.4375 kr.
            assertThat(weighing(Tare.none(), 1_235, new BigDecimal("12.50")).amount())
                    .isEqualTo(new BigDecimal("15.44"));
            // 0.333 kg × 10.00 kr. = 3.33 kr.
            assertThat(weighing(Tare.none(), 333, new BigDecimal("10.00")).amount())
                    .isEqualTo(new BigDecimal("3.33"));
        }

        /** AC5. */
        @Test
        void noValidPriceIsMarkedMissingPriceAndCountsAsZero() {
            Weighing weighing = weighing(THREE_DELI_TUBS, 1_390, null);

            assertThat(weighing.getPriceStatus()).isEqualTo(PriceStatus.MISSING);
            assertThat(weighing.getPricePerKg()).isNull();
            assertThat(weighing.amount()).isEqualTo(new BigDecimal("0.00"));
        }
    }

    private static Weighing weighing(Tare tare, int grossGrams, BigDecimal pricePerKg) {
        return new Weighing(
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                LocalDate.of(2030, 7, 29),
                tare,
                grossGrams,
                pricePerKg,
                UUID.randomUUID(),
                Instant.parse("2030-07-29T08:00:00Z"));
    }
}
