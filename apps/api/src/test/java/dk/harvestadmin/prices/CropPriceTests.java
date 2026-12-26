package dk.harvestadmin.prices;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Business rules of a default price and the chain of periods (US-PR-01), without Spring or a database. */
class CropPriceTests {

    private static final UUID ORGANISATION = UUID.randomUUID();
    private static final UUID SPINACH = UUID.randomUUID();
    private static final LocalDate WEEK_20 = LocalDate.of(2026, 5, 11);
    private static final LocalDate WEEK_25 = LocalDate.of(2026, 6, 15);
    private static final LocalDate WEEK_30 = LocalDate.of(2026, 7, 20);

    /** AC1: a price from week 20 is valid from Monday of week 20, and then until a new one. */
    @Nested
    class PriceFromAWeek {

        @Test
        void priceFromWeek20StartsOnMondayOfWeek20() {
            assertThat(CropPrice.firstDayOfWeek(2026, 20)).isEqualTo(WEEK_20);
        }

        @Test
        void priceWithoutEndCoversEveryDayFromItsFirst() {
            CropPrice price = price(WEEK_20, null, "100");

            assertThat(price.covers(WEEK_20)).isTrue();
            assertThat(price.covers(LocalDate.of(2030, 1, 1))).isTrue();
            assertThat(price.covers(WEEK_20.minusDays(1))).isFalse();
        }

        @Test
        void week53IsRejectedInAYearWith52Weeks() {
            assertThat(CropPrice.firstDayOfWeek(2026, 53)).isEqualTo(LocalDate.of(2026, 12, 28));
            assertThatThrownBy(() -> CropPrice.firstDayOfWeek(2027, 53)).isInstanceOf(InvalidValueException.class);
        }

        @Test
        void priceIsStoredWithTwoDecimals() {
            assertThat(price(WEEK_20, null, "100").getPricePerKg()).isEqualTo(new BigDecimal("100.00"));
            assertThat(price(WEEK_20, null, "12.5").getPricePerKg()).isEqualTo(new BigDecimal("12.50"));
        }

        @ParameterizedTest
        @ValueSource(strings = {"0", "-1", "12.345", "100000000"})
        void priceThatIsNotAPositiveAmountIsRejected(String pricePerKg) {
            assertThatThrownBy(() -> price(WEEK_20, null, pricePerKg)).isInstanceOf(InvalidValueException.class);
        }

        @Test
        void missingPriceIsRejected() {
            assertThatThrownBy(() -> new CropPrice(ORGANISATION, SPINACH, WEEK_20, null, null))
                    .isInstanceOf(InvalidValueException.class);
        }
    }

    /** AC2: a new price ends the one before it the day before, so the periods never overlap. */
    @Nested
    class NewPriceEndsThePrevious {

        @Test
        void newPriceFromWeek30EndsThePriceFromWeek20() {
            CropPrice week20 = price(WEEK_20, null, "100");
            PriceChain chain = new PriceChain(List.of(week20));

            assertThat(chain.endedBy(WEEK_30)).containsSame(week20);
            assertThat(chain.lastDayOfNewPrice(WEEK_30)).isEmpty();
        }

        @Test
        void newPriceBetweenTwoEndsTheDayBeforeTheNext() {
            CropPrice week20 = price(WEEK_20, WEEK_30.minusDays(1), "100");
            CropPrice week30 = price(WEEK_30, null, "80");
            PriceChain chain = new PriceChain(List.of(week30, week20));

            assertThat(chain.endedBy(WEEK_25)).containsSame(week20);
            assertThat(chain.lastDayOfNewPrice(WEEK_25)).contains(WEEK_30.minusDays(1));
        }

        @Test
        void newPriceBeforeTheFirstEndsNothing() {
            PriceChain chain = new PriceChain(List.of(price(WEEK_20, null, "100")));

            assertThat(chain.endedBy(WEEK_20.minusWeeks(5))).isEmpty();
            assertThat(chain.lastDayOfNewPrice(WEEK_20.minusWeeks(5))).contains(WEEK_20.minusDays(1));
        }

        @Test
        void priceStartingTheSameDayIsNotEndedSoTheDatabaseRejectsTheOverlap() {
            PriceChain chain = new PriceChain(List.of(price(WEEK_20, null, "100")));

            assertThat(chain.endedBy(WEEK_20)).isEmpty();
        }

        @Test
        void endingAPriceBeforeItStartsIsRejected() {
            CropPrice week20 = price(WEEK_20, null, "100");

            assertThatThrownBy(() -> week20.endOn(WEEK_20.minusDays(1))).isInstanceOf(InvalidValueException.class);
        }
    }

    /** Deleting a price undoes adding it: the price before takes over its period. */
    @Nested
    class DeletedPrice {

        @Test
        void priceBeforeIsTheOneEndingTheDayBefore() {
            CropPrice week20 = price(WEEK_20, WEEK_25.minusDays(1), "100");
            CropPrice week25 = price(WEEK_25, WEEK_30.minusDays(1), "90");
            CropPrice week30 = price(WEEK_30, null, "80");
            PriceChain chain = new PriceChain(List.of(week20, week25, week30));

            assertThat(chain.before(week30)).containsSame(week25);
            assertThat(chain.before(week25)).containsSame(week20);
            assertThat(chain.before(week20)).isEmpty();
        }
    }

    /** AC4: correcting a price keeps its period, so other days keep their price. */
    @Test
    void correctingAPriceKeepsItsPeriod() {
        CropPrice week20 = price(WEEK_20, WEEK_30.minusDays(1), "100");

        week20.changePrice(new BigDecimal("95.5"));

        assertThat(week20.getPricePerKg()).isEqualTo(new BigDecimal("95.50"));
        assertThat(week20.getValidFrom()).isEqualTo(WEEK_20);
        assertThat(week20.getValidTo()).isEqualTo(WEEK_30.minusDays(1));
    }

    private static CropPrice price(LocalDate from, LocalDate to, String pricePerKg) {
        return new CropPrice(ORGANISATION, SPINACH, from, to, new BigDecimal(pricePerKg));
    }
}
