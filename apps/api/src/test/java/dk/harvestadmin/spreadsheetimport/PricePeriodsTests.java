package dk.harvestadmin.spreadsheetimport;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.prices.ImportedPrice;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Default price periods derived from the prices typed in the week sheets (US-IM-01). */
class PricePeriodsTests {

    private static final LocalDate WEEK_10 = LocalDate.of(2030, 3, 4);
    private static final LocalDate WEEK_11 = WEEK_10.plusWeeks(1);
    private static final LocalDate WEEK_12 = WEEK_10.plusWeeks(2);
    private static final LocalDate WEEK_14 = WEEK_10.plusWeeks(4);

    @Test
    void weeksInARowWithTheSamePriceAreOnePeriodWithoutAnEnd() {
        PricePeriods.Result result = PricePeriods.derive(List.of(
                price("A", WEEK_10, "45", 1_000), price("B", WEEK_10, "45", 500), price("A", WEEK_11, "45.00", 0)));

        assertThat(result.byCrop().get("Spinach")).containsExactly(new ImportedPrice(WEEK_10, null, money("45")));
        assertThat(result.conflicts()).isEmpty();
    }

    @Test
    void aNewPriceStartsOnMondayAndEndsThePreviousOneTheDayBefore() {
        PricePeriods.Result result = PricePeriods.derive(List.of(
                price("A", WEEK_10, "45", 1_000), price("A", WEEK_12, "50", 1_000)));

        assertThat(result.byCrop().get("Spinach")).containsExactly(
                new ImportedPrice(WEEK_10, WEEK_12.minusDays(1), money("45")), new ImportedPrice(WEEK_12, null, money("50")));
    }

    @Test
    void aWeekWithoutAPriceContinuesThePriceBeforeIt() {
        PricePeriods.Result result = PricePeriods.derive(List.of(
                price("A", WEEK_10, "45", 1_000), price("A", WEEK_14, "45", 1_000)));

        assertThat(result.byCrop().get("Spinach")).containsExactly(new ImportedPrice(WEEK_10, null, money("45")));
    }

    @Test
    void differentPricesInAWeekUseThePriceWithTheMostGramsAndAreReported() {
        PricePeriods.Result result = PricePeriods.derive(List.of(
                price("A", WEEK_10, "45", 1_000), price("B", WEEK_10, "50", 3_000)));

        assertThat(result.byCrop().get("Spinach")).containsExactly(new ImportedPrice(WEEK_10, null, money("50")));
        assertThat(result.conflicts()).containsExactly(new PricePeriods.Conflict(
                "Spinach", WEEK_10, Map.of("A", new BigDecimal("45"), "B", new BigDecimal("50")), money("50")));
    }

    @Test
    void withEqualGramsThePreviousWeeksPriceIsKept() {
        PricePeriods.Result result = PricePeriods.derive(List.of(
                price("A", WEEK_10, "50", 1_000),
                price("A", WEEK_11, "45", 2_000),
                price("B", WEEK_11, "50", 2_000)));

        assertThat(result.byCrop().get("Spinach")).containsExactly(new ImportedPrice(WEEK_10, null, money("50")));
        assertThat(result.conflicts()).hasSize(1);
    }

    @Test
    void withEqualGramsAndNoPreviousPriceTheLowestIsChosen() {
        PricePeriods.Result result = PricePeriods.derive(List.of(
                price("A", WEEK_10, "50", 0), price("B", WEEK_10, "45", 0)));

        assertThat(result.byCrop().get("Spinach")).containsExactly(new ImportedPrice(WEEK_10, null, money("45")));
    }

    @Test
    void eachCropHasItsOwnPeriods() {
        PricePeriods.Result result = PricePeriods.derive(List.of(
                price("A", WEEK_10, "45", 1_000), new WeekPrice("Basil", "A", WEEK_11, new BigDecimal("200"), 100)));

        assertThat(result.byCrop()).containsOnlyKeys("Spinach", "Basil");
        assertThat(result.byCrop().get("Basil")).containsExactly(new ImportedPrice(WEEK_11, null, money("200")));
    }

    private static WeekPrice price(String customer, LocalDate monday, String pricePerKg, long grams) {
        return new WeekPrice("Spinach", customer, monday, new BigDecimal(pricePerKg), grams);
    }

    private static BigDecimal money(String amount) {
        return new BigDecimal(amount).setScale(2);
    }
}
