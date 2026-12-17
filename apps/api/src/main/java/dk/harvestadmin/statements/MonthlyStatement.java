package dk.harvestadmin.statements;

import dk.harvestadmin.customers.CustomerResponse;
import dk.harvestadmin.weighing.PriceStatus;
import dk.harvestadmin.weighing.StatementLineTotal;
import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;

/**
 * The draft monthly statement of one invoiced customer (US-MO-01), calculated when it is shown
 * (docs/design/data-model.md, D4): one line per crop and price, with the farm's name and organic
 * certification number in its head (AC6).
 *
 * <p>Every line's amount is already the sum of amounts rounded per weighing (BR-06), so the total
 * adds the lines up and never rounds again: the lines give the total exactly (AC4). The web app
 * names and sorts the lines, because it already has the crops and categories.
 */
record MonthlyStatement(
        CustomerResponse customer,
        YearMonth month,
        String organisationName,
        String organicCertNumber,
        List<StatementLineTotal> lines,
        Total total) {

    /** The lines added up. The weighings missing a price are counted on their own (AC5). */
    record Total(int weighings, long netGrams, BigDecimal amount, int missingPriceWeighings, long missingPriceGrams) {

        static final Total NONE = new Total(0, 0, BigDecimal.ZERO.setScale(2), 0, 0);

        Total plus(StatementLineTotal line) {
            boolean missing = line.priceStatus() == PriceStatus.MISSING;
            return new Total(
                    weighings + line.weighings(),
                    netGrams + line.netGrams(),
                    amount.add(line.amount()),
                    missingPriceWeighings + (missing ? line.weighings() : 0),
                    missingPriceGrams + (missing ? line.netGrams() : 0));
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
            List<StatementLineTotal> lines) {
        List<StatementLineTotal> sorted = lines.stream().sorted(ORDER).toList();
        Total total = Total.NONE;
        for (StatementLineTotal line : sorted) {
            total = total.plus(line);
        }
        return new MonthlyStatement(customer, month, organisationName, organicCertNumber, sorted, total);
    }
}
