package dk.harvestadmin.statements;

import dk.harvestadmin.customers.CustomerResponse;
import dk.harvestadmin.deliveryfees.DeliveryDay;
import dk.harvestadmin.weighing.PriceStatus;
import dk.harvestadmin.weighing.StatementLineTotal;
import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;

/**
 * The draft monthly statement of one invoiced customer (US-MO-01), calculated when it is shown
 * (docs/design/data-model.md, D4): one line per crop and price, one line per delivery day with the
 * delivery fee (US-PR-07), and the farm's name and organic certification number in its head (AC6).
 *
 * <p>Every crop line's amount is already the sum of amounts rounded per weighing (BR-06), and a fee
 * is a whole amount in øre, so the total adds the lines up and never rounds again: the lines give
 * the total exactly (AC4). The web app names and sorts the crop lines, because it already has the
 * crops and categories.
 */
record MonthlyStatement(
        CustomerResponse customer,
        YearMonth month,
        String organisationName,
        String organicCertNumber,
        List<StatementLineTotal> lines,
        List<DeliveryDay> deliveryDays,
        Total total) {

    /**
     * The lines added up. The weighings missing a price are counted on their own (AC5), and so are
     * the delivery fees, which are in {@code amount} but not in {@code netGrams}.
     */
    record Total(
            int weighings,
            long netGrams,
            BigDecimal amount,
            int missingPriceWeighings,
            long missingPriceGrams,
            int deliveryFees,
            BigDecimal deliveryFeeAmount) {

        static final Total NONE =
                new Total(0, 0, BigDecimal.ZERO.setScale(2), 0, 0, 0, BigDecimal.ZERO.setScale(2));

        Total plus(StatementLineTotal line) {
            boolean missing = line.priceStatus() == PriceStatus.MISSING;
            return new Total(
                    weighings + line.weighings(),
                    netGrams + line.netGrams(),
                    amount.add(line.amount()),
                    missingPriceWeighings + (missing ? line.weighings() : 0),
                    missingPriceGrams + (missing ? line.netGrams() : 0),
                    deliveryFees,
                    deliveryFeeAmount);
        }

        Total plus(DeliveryDay fee) {
            return new Total(
                    weighings,
                    netGrams,
                    amount.add(fee.amount()),
                    missingPriceWeighings,
                    missingPriceGrams,
                    deliveryFees + 1,
                    deliveryFeeAmount.add(fee.amount()));
        }
    }

    /** Lines in a fixed order: by crop, then priced from the lowest price, then free, then missing. */
    private static final Comparator<StatementLineTotal> ORDER = Comparator.comparing(StatementLineTotal::cropId)
            .thenComparingInt(line -> switch (line.priceStatus()) {
                case PRICED -> 0;
                case FREE -> 1;
                case MISSING -> 2;
            })
            .thenComparing(
                    StatementLineTotal::pricePerKg, Comparator.nullsLast(Comparator.naturalOrder()));

    static MonthlyStatement of(
            CustomerResponse customer,
            YearMonth month,
            String organisationName,
            String organicCertNumber,
            List<StatementLineTotal> lines,
            List<DeliveryDay> deliveryDays) {
        List<StatementLineTotal> sorted = lines.stream().sorted(ORDER).toList();
        List<DeliveryDay> days = deliveryDays.stream()
                .sorted(Comparator.comparing(DeliveryDay::day))
                .toList();
        Total total = Total.NONE;
        for (StatementLineTotal line : sorted) {
            total = total.plus(line);
        }
        for (DeliveryDay day : days) {
            if (day.charged()) {
                total = total.plus(day);
            }
        }
        return new MonthlyStatement(customer, month, organisationName, organicCertNumber, sorted, days, total);
    }

    /** The delivery fee lines: one per delivery day with the fee set (US-PR-07 AC5, US-MO-01 AC7). */
    List<DeliveryDay> feeLines() {
        return deliveryDays.stream().filter(DeliveryDay::charged).toList();
    }
}
