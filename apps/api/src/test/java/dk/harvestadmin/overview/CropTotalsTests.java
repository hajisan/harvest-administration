package dk.harvestadmin.overview;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.weighing.CropPeriodTotal;
import dk.harvestadmin.weighing.PeriodTotal;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** US-OV-02: how the weighings per crop and customer become the lines of the crop table. */
class CropTotalsTests {

    private static final UUID KALE = UUID.randomUUID();
    private static final UUID SPINACH = UUID.randomUUID();
    private static final UUID RESTAURANT_A = UUID.randomUUID();
    private static final UUID RESTAURANT_B = UUID.randomUUID();

    /** AC1: kg and kr. per crop and customer, and the crop's total. */
    @Test
    void oneLinePerCropWithItsCustomersAndTotal() {
        CropTotals totals = CropTotals.of(List.of(
                total(KALE, RESTAURANT_A, 14_200, "1704.00", 0),
                total(KALE, RESTAURANT_B, 9_800, "1176.00", 0),
                total(SPINACH, RESTAURANT_B, 3_200, "832.00", 0)));

        assertThat(totals.crops()).hasSize(2);
        CropTotals.CropLine kale = lineOf(totals, KALE);
        assertThat(kale.customers())
                .extracting(CropTotals.CustomerCell::customerId)
                .containsExactlyInAnyOrder(RESTAURANT_A, RESTAURANT_B);
        assertThat(kale.total().netGrams()).isEqualTo(24_000);
        assertThat(kale.total().amount()).isEqualByComparingTo("2880.00");
        assertThat(lineOf(totals, SPINACH).customers()).singleElement().satisfies(cell -> assertThat(
                        cell.customerId())
                .isEqualTo(RESTAURANT_B));
    }

    /** A crop with priced weighings and weighings missing a price keeps both in its total. */
    @Test
    void cropTotalKeepsTheAmountAndTheGramsMissingAPrice() {
        CropTotals totals = CropTotals.of(List.of(
                total(KALE, RESTAURANT_A, 3_000, "120.00", 1_000), total(KALE, RESTAURANT_B, 2_400, "0.00", 2_400)));

        Totals kale = lineOf(totals, KALE).total();
        assertThat(kale.netGrams()).isEqualTo(5_400);
        assertThat(kale.amount()).isEqualByComparingTo("120.00");
        assertThat(kale.missingPriceGrams()).isEqualTo(3_400);
        assertThat(kale.missingPriceWeighings()).isEqualTo(2);
    }

    @Test
    void periodWithoutWeighingsHasNoLines() {
        assertThat(CropTotals.of(List.of()).crops()).isEmpty();
    }

    private static CropTotals.CropLine lineOf(CropTotals totals, UUID cropId) {
        return totals.crops().stream()
                .filter(line -> line.cropId().equals(cropId))
                .findFirst()
                .orElseThrow();
    }

    private static CropPeriodTotal total(UUID crop, UUID customer, long grams, String amount, long missingGrams) {
        return new CropPeriodTotal(
                crop,
                new PeriodTotal(customer, 1, grams, new BigDecimal(amount), missingGrams > 0 ? 1 : 0, missingGrams));
    }
}
