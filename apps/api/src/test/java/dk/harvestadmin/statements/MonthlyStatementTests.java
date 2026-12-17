package dk.harvestadmin.statements;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.customers.CustomerResponse;
import dk.harvestadmin.customers.TagColour;
import dk.harvestadmin.weighing.PriceStatus;
import dk.harvestadmin.weighing.StatementLineTotal;
import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** US-MO-01: how the lines of a monthly statement are put together. All figures are made up. */
class MonthlyStatementTests {

    private static final CustomerResponse RESTAURANT_B =
            new CustomerResponse(UUID.randomUUID(), "Restaurant B", true, false, TagColour.KOBBER);
    private static final UUID KALE = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final UUID SPINACH = UUID.fromString("00000000-0000-0000-0000-000000000002");

    /** AC4: the total adds up the lines' amounts, already rounded per weighing, and never rounds again. */
    @Test
    void totalIsExactlyTheSumOfTheLines() {
        MonthlyStatement statement = statement(
                priced(KALE, "10.01", 3, 1_665, "16.68"),
                priced(SPINACH, "1.00", 1, 5, "0.01"),
                priced(KALE, "12.50", 2, 2_000, "25.00"));

        BigDecimal sumOfLines =
                statement.lines().stream().map(StatementLineTotal::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(statement.total().amount()).isEqualByComparingTo(sumOfLines).isEqualByComparingTo("41.69");
        assertThat(statement.total().netGrams()).isEqualTo(3_670);
        assertThat(statement.total().weighings()).isEqualTo(6);
    }

    /** AC3: a crop with two prices in the month stays two lines, the lower price first. */
    @Test
    void cropWithTwoPricesIsTwoLinesLowestPriceFirst() {
        MonthlyStatement statement =
                statement(priced(KALE, "45.00", 1, 1_000, "45.00"), priced(KALE, "40.00", 1, 1_000, "40.00"));

        assertThat(statement.lines())
                .extracting(StatementLineTotal::pricePerKg)
                .containsExactly(new BigDecimal("40.00"), new BigDecimal("45.00"));
    }

    /** AC5: weighings missing a price count in kg and on their own, but not in kr. */
    @Test
    void missingPriceCountsInKgAndOnItsOwnButNotInKr() {
        MonthlyStatement statement = statement(
                priced(KALE, "40.00", 1, 1_000, "40.00"),
                unpriced(KALE, PriceStatus.MISSING, 2, 2_400),
                unpriced(SPINACH, PriceStatus.FREE, 1, 700));

        assertThat(statement.total().netGrams()).isEqualTo(4_100);
        assertThat(statement.total().amount()).isEqualByComparingTo("40.00");
        assertThat(statement.total().missingPriceWeighings()).isEqualTo(2);
        assertThat(statement.total().missingPriceGrams()).isEqualTo(2_400);
    }

    @Test
    void freeAndMissingComeAfterThePricedLinesOfTheCrop() {
        MonthlyStatement statement = statement(
                unpriced(KALE, PriceStatus.MISSING, 1, 100),
                unpriced(KALE, PriceStatus.FREE, 1, 100),
                priced(KALE, "40.00", 1, 1_000, "40.00"));

        assertThat(statement.lines())
                .extracting(StatementLineTotal::priceStatus)
                .containsExactly(PriceStatus.PRICED, PriceStatus.FREE, PriceStatus.MISSING);
    }

    @Test
    void monthWithoutWeighingsHasNoLinesAndZeroTotal() {
        MonthlyStatement statement = statement();

        assertThat(statement.lines()).isEmpty();
        assertThat(statement.total()).isEqualTo(MonthlyStatement.Total.NONE);
    }

    private static MonthlyStatement statement(StatementLineTotal... lines) {
        return MonthlyStatement.of(RESTAURANT_B, YearMonth.of(2030, 3), "Example Farm", "DK-ØKO-000", List.of(lines));
    }

    private static StatementLineTotal priced(UUID crop, String price, int weighings, long grams, String amount) {
        return new StatementLineTotal(
                crop, PriceStatus.PRICED, new BigDecimal(price), weighings, grams, new BigDecimal(amount));
    }

    private static StatementLineTotal unpriced(UUID crop, PriceStatus status, int weighings, long grams) {
        return new StatementLineTotal(crop, status, null, weighings, grams, new BigDecimal("0.00"));
    }
}
