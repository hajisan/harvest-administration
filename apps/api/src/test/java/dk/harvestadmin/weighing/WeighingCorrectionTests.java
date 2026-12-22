package dk.harvestadmin.weighing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.InvalidValueException;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/** The business rules of correcting, deleting and restoring a weighing and of its history (US-VE-02, BR-04, BR-10). */
class WeighingCorrectionTests {

    private static final UUID ORGANISATION = UUID.randomUUID();
    private static final UUID SPINACH = UUID.randomUUID();
    private static final UUID KALE = UUID.randomUUID();
    private static final UUID RESTAURANT_A = UUID.randomUUID();
    private static final UUID RESTAURANT_B = UUID.randomUUID();
    private static final UUID DELI_TUB = UUID.randomUUID();
    private static final UUID CRATE = UUID.randomUUID();
    private static final UUID GARDENER = UUID.randomUUID();
    private static final LocalDate DAY = LocalDate.of(2030, 7, 29);
    private static final Instant REGISTERED_AT = Instant.parse("2030-07-29T08:00:00Z");
    private static final BigDecimal PRICE = new BigDecimal("40.00");
    private static final BigDecimal OTHER_PRICE = new BigDecimal("55.00");

    /** A lookup that must not be asked: the price is kept. */
    private static final Weighing.PriceLookup NOT_ASKED = (crop, customer, day) -> {
        throw new AssertionError("The price must not be looked up again");
    };

    /** AC1: the new values are saved, and the price follows BR-04. */
    @Nested
    class Correction {

        @Test
        void ac1_newWeightAndContainerAreSavedAndTheNetIsWorkedOutAgain() {
            Weighing weighing = spinachForRestaurantA(new Tare(DELI_TUB, 3, 130), 1_390, PRICE);
            assertThat(weighing.cropAndCustomerFixed()).isFalse();

            weighing.correct(SPINACH, RESTAURANT_A, new Tare(CRATE, 1, 900), 2_400, NOT_ASKED);

            assertThat(weighing.getContainerId()).isEqualTo(CRATE);
            assertThat(weighing.getContainerCount()).isEqualTo(1);
            assertThat(weighing.getTareGramsEach()).isEqualTo(900);
            assertThat(weighing.getGrossGrams()).isEqualTo(2_400);
            assertThat(weighing.getNetGrams()).isEqualTo(1_500);
        }

        @Test
        void newWeightKeepsThePriceAndTheAmountFollowsTheNet() {
            Weighing weighing = spinachForRestaurantA(Tare.none(), 1_000, PRICE);

            weighing.correct(SPINACH, RESTAURANT_A, Tare.none(), 500, NOT_ASKED);

            assertThat(weighing.getPricePerKg()).isEqualByComparingTo(PRICE);
            assertThat(weighing.getPriceStatus()).isEqualTo(PriceStatus.PRICED);
            assertThat(weighing.amount()).isEqualByComparingTo("20.00");
        }

        @Test
        void newWeightKeepsAMissingPriceAndAFreeMark() {
            Weighing missing = spinachForRestaurantA(Tare.none(), 1_000, null);
            Weighing free = spinachForRestaurantA(Tare.none(), 1_000, null);
            free.markFree(true);

            missing.correct(SPINACH, RESTAURANT_A, Tare.none(), 800, NOT_ASKED);
            free.correct(SPINACH, RESTAURANT_A, Tare.none(), 800, NOT_ASKED);

            assertThat(missing.getPriceStatus()).isEqualTo(PriceStatus.MISSING);
            assertThat(free.getPriceStatus()).isEqualTo(PriceStatus.FREE);
        }

        @Test
        void newCropGetsThePriceValidOnTheWeighingsDay() {
            Weighing weighing = spinachForRestaurantA(Tare.none(), 1_000, PRICE);

            weighing.correct(KALE, RESTAURANT_A, Tare.none(), 1_000, (crop, customer, day) -> {
                assertThat(crop).isEqualTo(KALE);
                assertThat(customer).isEqualTo(RESTAURANT_A);
                assertThat(day).isEqualTo(DAY);
                return OTHER_PRICE;
            });

            assertThat(weighing.getCropId()).isEqualTo(KALE);
            assertThat(weighing.getPricePerKg()).isEqualByComparingTo(OTHER_PRICE);
            assertThat(weighing.amount()).isEqualByComparingTo("55.00");
        }

        @Test
        void newCustomerWithoutAPriceIsMissingAPrice() {
            Weighing weighing = spinachForRestaurantA(Tare.none(), 1_000, PRICE);

            weighing.correct(SPINACH, RESTAURANT_B, Tare.none(), 1_000, (crop, customer, day) -> null);

            assertThat(weighing.getCustomerId()).isEqualTo(RESTAURANT_B);
            assertThat(weighing.getPricePerKg()).isNull();
            assertThat(weighing.getPriceStatus()).isEqualTo(PriceStatus.MISSING);
        }

        @Test
        void newCropDropsAFreeMark() {
            Weighing weighing = spinachForRestaurantA(Tare.none(), 1_000, null);
            weighing.markFree(true);

            weighing.correct(KALE, RESTAURANT_A, Tare.none(), 1_000, (crop, customer, day) -> null);

            assertThat(weighing.getPriceStatus()).isEqualTo(PriceStatus.MISSING);
        }

        @Test
        void netNotAboveZeroIsRejected() {
            Weighing weighing = spinachForRestaurantA(Tare.none(), 1_000, PRICE);

            assertThatThrownBy(() -> weighing.correct(SPINACH, RESTAURANT_A, new Tare(CRATE, 1, 900), 900, NOT_ASKED))
                    .isInstanceOf(InvalidValueException.class)
                    .hasMessage(Weighing.NET_NOT_ABOVE_ZERO);
            assertThat(weighing.getNetGrams()).isEqualTo(1_000);
        }

        @Test
        void cropAndCustomerOfAWeighingOnAnOrderLineCannotChange() {
            Weighing onLine = new Weighing(
                    ORGANISATION,
                    UUID.randomUUID(),
                    UUID.randomUUID(),
                    SPINACH,
                    RESTAURANT_A,
                    DAY,
                    Tare.none(),
                    1_000,
                    PRICE,
                    GARDENER,
                    REGISTERED_AT,
                    REGISTERED_AT);

            assertThat(onLine.cropAndCustomerFixed()).isTrue();
            assertThatThrownBy(() -> onLine.correct(KALE, RESTAURANT_A, Tare.none(), 1_000, NOT_ASKED))
                    .isInstanceOf(ConflictException.class)
                    .hasMessage(Weighing.KEY_FIXED);
            assertThatThrownBy(() -> onLine.correct(SPINACH, RESTAURANT_B, Tare.none(), 1_000, NOT_ASKED))
                    .isInstanceOf(ConflictException.class);
            onLine.correct(SPINACH, RESTAURANT_A, Tare.none(), 800, NOT_ASKED);
            assertThat(onLine.getNetGrams()).isEqualTo(800);
        }

        @Test
        void cropAndCustomerOfAnImportedWeighingCannotChangeButItsWeightCan() {
            Weighing imported = Weighing.fromSpreadsheet(
                    ORGANISATION,
                    new SpreadsheetWeighing(SPINACH, RESTAURANT_A, DAY, 150_000, PRICE),
                    GARDENER,
                    REGISTERED_AT);

            assertThat(imported.cropAndCustomerFixed()).isTrue();
            assertThatThrownBy(() -> imported.correct(KALE, RESTAURANT_A, Tare.none(), 1_000, NOT_ASKED))
                    .isInstanceOf(ConflictException.class)
                    .hasMessage(Weighing.KEY_FIXED);
            // A cell is a whole day's harvest, so the limit on one weighing at the scale does not apply.
            imported.correct(SPINACH, RESTAURANT_A, Tare.none(), 140_000, NOT_ASKED);
            assertThat(imported.getNetGrams()).isEqualTo(140_000);
        }
    }

    /** AC2 and AC4: deleting keeps the weighing with who and when, and undoing restores it. */
    @Nested
    class Deletion {

        @Test
        void ac2_deletedWeighingIsKeptWithWhoAndWhen() {
            Weighing weighing = spinachForRestaurantA(Tare.none(), 1_000, PRICE);
            Instant at = Instant.parse("2030-07-29T09:00:00Z");

            weighing.markDeleted(GARDENER, at);

            assertThat(weighing.isDeleted()).isTrue();
            assertThat(weighing.getDeletedBy()).isEqualTo(GARDENER);
            assertThat(weighing.getDeletedAt()).isEqualTo(at);
            assertThat(weighing.getNetGrams()).isEqualTo(1_000);
        }

        @Test
        void ac4_restoredWeighingIsNoLongerDeleted() {
            Weighing weighing = spinachForRestaurantA(Tare.none(), 1_000, PRICE);
            weighing.markDeleted(GARDENER, REGISTERED_AT);

            weighing.restore();

            assertThat(weighing.isDeleted()).isFalse();
            assertThat(weighing.getDeletedBy()).isNull();
            assertThat(weighing.getDeletedAt()).isNull();
        }

        @Test
        void deletedWeighingIsNotDeletedAgainCorrectedOrGivenAPrice() {
            Weighing weighing = spinachForRestaurantA(Tare.none(), 1_000, null);
            weighing.markDeleted(GARDENER, REGISTERED_AT);

            assertThatThrownBy(() -> weighing.markDeleted(GARDENER, REGISTERED_AT))
                    .isInstanceOf(ConflictException.class)
                    .hasMessage(Weighing.DELETED);
            assertThatThrownBy(() -> weighing.correct(SPINACH, RESTAURANT_A, Tare.none(), 500, NOT_ASKED))
                    .isInstanceOf(ConflictException.class);
            assertThatThrownBy(() -> weighing.receivePrice(PRICE)).isInstanceOf(ConflictException.class);
            assertThatThrownBy(() -> weighing.markFree(true)).isInstanceOf(ConflictException.class);
        }

        @Test
        void weighingThatIsNotDeletedIsNotRestored() {
            Weighing weighing = spinachForRestaurantA(Tare.none(), 1_000, PRICE);

            assertThatThrownBy(weighing::restore)
                    .isInstanceOf(ConflictException.class)
                    .hasMessage(Weighing.NOT_DELETED);
        }
    }

    /** AC3: the registration first, then every change in order. */
    @Nested
    class History {

        @Test
        void ac3_historyStartsWithTheValuesTheWeighingWasRegisteredWith() {
            Weighing weighing = spinachForRestaurantA(Tare.none(), 1_000, PRICE);
            WeighingValues registered = weighing.values();
            weighing.correct(SPINACH, RESTAURANT_A, Tare.none(), 800, NOT_ASKED);
            UUID admin = UUID.randomUUID();
            WeighingChange update = new WeighingChange(
                    WeighingChangeKind.UPDATE,
                    Instant.parse("2030-07-29T09:00:00Z"),
                    admin,
                    registered,
                    weighing.values());
            WeighingChange deletion = new WeighingChange(
                    WeighingChangeKind.DELETE, Instant.parse("2030-07-29T10:00:00Z"), admin, null, null);

            List<WeighingChange> history = WeighingChange.historyOf(weighing, List.of(update, deletion));

            assertThat(history)
                    .extracting(WeighingChange::kind)
                    .containsExactly(WeighingChangeKind.REGISTER, WeighingChangeKind.UPDATE, WeighingChangeKind.DELETE);
            assertThat(history.getFirst().at()).isEqualTo(REGISTERED_AT);
            assertThat(history.getFirst().by()).isEqualTo(GARDENER);
            assertThat(history.getFirst().after().netGrams()).isEqualTo(1_000);
        }

        @Test
        void weighingThatWasNeverUpdatedWasRegisteredWithItsValuesNow() {
            Weighing weighing = spinachForRestaurantA(new Tare(DELI_TUB, 2, 130), 1_260, PRICE);

            List<WeighingChange> history = WeighingChange.historyOf(weighing, List.of());

            assertThat(history).singleElement().satisfies(registered -> {
                assertThat(registered.kind()).isEqualTo(WeighingChangeKind.REGISTER);
                assertThat(registered.after()).isEqualTo(weighing.values());
                assertThat(registered.before()).isNull();
            });
        }

        @Test
        void valuesReadBackWithAnotherPriceScaleAreTheSame() {
            WeighingValues stored = spinachForRestaurantA(Tare.none(), 1_000, new BigDecimal("45.00")).values();
            WeighingValues read = new WeighingValues(
                    SPINACH, RESTAURANT_A, null, 0, 0, 1_000, 1_000, new BigDecimal("45"), PriceStatus.PRICED);

            assertThat(read.sameAs(stored)).isTrue();
            assertThat(read.amount()).isEqualByComparingTo("45.00");
        }
    }

    private static Weighing spinachForRestaurantA(Tare tare, int grossGrams, BigDecimal pricePerKg) {
        return new Weighing(
                ORGANISATION, SPINACH, RESTAURANT_A, DAY, tare, grossGrams, pricePerKg, GARDENER, REGISTERED_AT);
    }
}
