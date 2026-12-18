package dk.harvestadmin.weighing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The day totals that every total of a period is added up from (US-OV-01, US-OV-02, US-OV-05).
 * All figures are made up.
 */
class DayCropTotalTests {

    private static final UUID KALE = UUID.randomUUID();
    private static final UUID ROCKET = UUID.randomUUID();
    private static final UUID RESTAURANT_A = UUID.randomUUID();
    private static final UUID RESTAURANT_B = UUID.randomUUID();

    private static final List<DayCropTotal> DAYS = List.of(
            day("2030-03-04", KALE, RESTAURANT_A, 2_000, "80.00", 0),
            day("2030-03-05", KALE, RESTAURANT_A, 1_000, "40.00", 0),
            day("2030-03-05", ROCKET, RESTAURANT_A, 300, "0.00", 300),
            day("2030-03-05", KALE, RESTAURANT_B, 500, "20.01", 0));

    @Test
    void perCustomerAddsUpEveryDayAndCropOfTheCustomer() {
        assertThat(DayCropTotal.perCustomer(DAYS))
                .containsExactly(
                        new PeriodTotal(RESTAURANT_A, 3, 3_300, new BigDecimal("120.00"), 1, 300),
                        new PeriodTotal(RESTAURANT_B, 1, 500, new BigDecimal("20.01"), 0, 0));
    }

    @Test
    void perCropAndCustomerAddsUpTheDaysOfEachPair() {
        assertThat(DayCropTotal.perCropAndCustomer(DAYS))
                .containsExactly(
                        new CropPeriodTotal(KALE, total(RESTAURANT_A, 2, 3_000, "120.00", 0)),
                        new CropPeriodTotal(ROCKET, total(RESTAURANT_A, 1, 300, "0.00", 300)),
                        new CropPeriodTotal(KALE, total(RESTAURANT_B, 1, 500, "20.01", 0)));
    }

    @Test
    void noDaysGiveNoTotals() {
        assertThat(DayCropTotal.perCustomer(List.of())).isEmpty();
        assertThat(DayCropTotal.perCropAndCustomer(List.of())).isEmpty();
    }

    @Test
    void totalsOfTwoCustomersAreNotAddedUp() {
        PeriodTotal a = DAYS.getFirst().total();
        PeriodTotal b = DAYS.getLast().total();

        assertThatThrownBy(() -> a.plus(b)).isInstanceOf(IllegalArgumentException.class);
    }

    private static PeriodTotal total(UUID customer, int weighings, long grams, String amount, long missing) {
        return new PeriodTotal(customer, weighings, grams, new BigDecimal(amount), missing > 0 ? 1 : 0, missing);
    }

    private static DayCropTotal day(String day, UUID crop, UUID customer, long grams, String amount, long missing) {
        return new DayCropTotal(
                LocalDate.parse(day),
                crop,
                new PeriodTotal(customer, 1, grams, new BigDecimal(amount), missing > 0 ? 1 : 0, missing));
    }
}
