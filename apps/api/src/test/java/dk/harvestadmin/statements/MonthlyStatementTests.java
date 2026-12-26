package dk.harvestadmin.statements;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.customers.CustomerResponse;
import dk.harvestadmin.customers.TagColour;
import dk.harvestadmin.deliveryfees.DeliveryDay;
import dk.harvestadmin.unweighedlines.UnweighedLineResponse;
import dk.harvestadmin.unweighedlines.UnweighedLineSource;
import dk.harvestadmin.weighing.PriceStatus;
import dk.harvestadmin.weighing.StatementLineTotal;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** US-MO-01: how the lines of a monthly statement are put together. All figures are made up. */
class MonthlyStatementTests {

    private static final CustomerResponse RESTAURANT_B =
            new CustomerResponse(UUID.randomUUID(), "Restaurant B", true, true, false, TagColour.KOBBER);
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

    /**
     * US-MO-01 AC7 and US-PR-07: the delivery fee lines count in the total, and the crop lines and
     * the fee lines add up to it exactly.
     */
    @Test
    void cropLinesAndDeliveryFeeLinesAddUpToTotal() {
        MonthlyStatement statement = withDays(
                List.of(priced(KALE, "10.01", 3, 1_665, "16.68"), priced(SPINACH, "12.50", 2, 2_000, "25.00")),
                List.of(fee("2030-03-04", true, "75.50"), fee("2030-03-11", true, "80.00")));

        BigDecimal sumOfLines = statement.lines().stream()
                .map(StatementLineTotal::amount)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .add(statement.feeLines().stream().map(DeliveryDay::amount).reduce(BigDecimal.ZERO, BigDecimal::add));
        assertThat(statement.total().amount()).isEqualByComparingTo(sumOfLines).isEqualByComparingTo("197.18");
        assertThat(statement.total().deliveryFees()).isEqualTo(2);
        assertThat(statement.total().deliveryFeeAmount()).isEqualByComparingTo("155.50");
        assertThat(statement.total().netGrams()).isEqualTo(3_665);
    }

    /** US-PR-07 AC5: the fee is per delivery, one line per delivery day with the fee set. */
    @Test
    void feeIsOneLinePerDeliveryDayWithTheFeeSet() {
        MonthlyStatement statement = withDays(
                List.of(priced(KALE, "40.00", 1, 1_000, "40.00")),
                List.of(fee("2030-03-11", true, "80.00"), fee("2030-03-04", false, "80.00"), fee("2030-03-18", true, "80.00")));

        assertThat(statement.deliveryDays())
                .extracting(DeliveryDay::day)
                .containsExactly(day("2030-03-04"), day("2030-03-11"), day("2030-03-18"));
        assertThat(statement.feeLines()).extracting(DeliveryDay::day).containsExactly(day("2030-03-11"), day("2030-03-18"));
        assertThat(statement.total().amount()).isEqualByComparingTo("200.00");
    }

    /** A day before the first amount cannot be charged, so it adds nothing. */
    @Test
    void dayWithoutAmountIsNotCharged() {
        MonthlyStatement statement = withDays(List.of(), List.of(new DeliveryDay(day("2030-03-04"), true, null)));

        assertThat(statement.feeLines()).isEmpty();
        assertThat(statement.total()).isEqualTo(MonthlyStatement.Total.NONE);
    }

    /**
     * US-MO-04 AC1: a line without a weighing counts in the total with its quantity times its price
     * per piece, and the crop lines, the fee lines and the lines without a weighing add up to it.
     */
    @Test
    void unweighedLineCountsInTheTotal() {
        MonthlyStatement statement = with(
                List.of(priced(KALE, "10.01", 3, 1_665, "16.68")),
                List.of(fee("2030-03-04", true, "75.50")),
                List.of(unweighed("2030-03-12", "Bucket of flowers", 3, "200.00")));

        assertThat(statement.unweighedLines()).extracting(UnweighedLineResponse::amount)
                .containsExactly(new BigDecimal("600.00"));
        assertThat(statement.total().amount()).isEqualByComparingTo("692.18");
        assertThat(statement.total().unweighedLines()).isEqualTo(1);
        assertThat(statement.total().unweighedAmount()).isEqualByComparingTo("600.00");
    }

    /** US-MO-04 AC6: a line without a weighing counts in kr. only, never in kg or as a weighing. */
    @Test
    void unweighedLineCountsInKrNotKg() {
        MonthlyStatement statement = with(
                List.of(priced(KALE, "40.00", 1, 1_000, "40.00")),
                List.of(),
                List.of(unweighed("2030-03-12", "Bucket of flowers", 2, "0.05")));

        assertThat(statement.total().netGrams()).isEqualTo(1_000);
        assertThat(statement.total().weighings()).isEqualTo(1);
        assertThat(statement.total().amount()).isEqualByComparingTo("40.10");
    }

    /** US-MO-04: the lines without a weighing are in date order, whatever order they came in. */
    @Test
    void unweighedLinesAreInDateOrder() {
        MonthlyStatement statement = with(
                List.of(),
                List.of(),
                List.of(unweighed("2030-03-20", "Wreath", 1, "150.00"), unweighed("2030-03-02", "Eggs", 10, "3.50")));

        assertThat(statement.unweighedLines()).extracting(UnweighedLineResponse::description)
                .containsExactly("Eggs", "Wreath");
        assertThat(statement.total().amount()).isEqualByComparingTo("185.00");
    }

    private static MonthlyStatement statement(StatementLineTotal... lines) {
        return withDays(List.of(lines), List.of());
    }

    private static MonthlyStatement withDays(List<StatementLineTotal> lines, List<DeliveryDay> days) {
        return with(lines, days, List.of());
    }

    private static MonthlyStatement with(
            List<StatementLineTotal> lines, List<DeliveryDay> days, List<UnweighedLineResponse> unweighedLines) {
        return MonthlyStatement.of(
                RESTAURANT_B, YearMonth.of(2030, 3), "Example Farm", "DK-ØKO-000", lines, days, unweighedLines);
    }

    private static UnweighedLineResponse unweighed(String date, String text, int quantity, String unitPrice) {
        BigDecimal price = new BigDecimal(unitPrice);
        return new UnweighedLineResponse(
                UUID.randomUUID(),
                RESTAURANT_B.id(),
                day(date),
                UnweighedLineSource.VEJNING,
                text,
                quantity,
                price,
                price.multiply(BigDecimal.valueOf(quantity)));
    }

    private static DeliveryDay fee(String date, boolean set, String amount) {
        return new DeliveryDay(day(date), set, new BigDecimal(amount));
    }

    private static LocalDate day(String date) {
        return LocalDate.parse(date);
    }

    private static StatementLineTotal priced(UUID crop, String price, int weighings, long grams, String amount) {
        return new StatementLineTotal(
                crop, PriceStatus.PRICED, new BigDecimal(price), weighings, grams, new BigDecimal(amount));
    }

    private static StatementLineTotal unpriced(UUID crop, PriceStatus status, int weighings, long grams) {
        return new StatementLineTotal(crop, status, null, weighings, grams, new BigDecimal("0.00"));
    }
}
