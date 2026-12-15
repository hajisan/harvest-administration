package dk.harvestadmin.overview;

import dk.harvestadmin.customers.CustomerResponse;
import dk.harvestadmin.weighing.PeriodTotal;
import java.text.Collator;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * The overview of a period (US-OV-01): one line per customer and the total of all of them.
 *
 * <p>The invoiced customers come first and the ones that are not invoiced, such as the farm shop,
 * after them, so the farm shop's sales stand apart from the restaurants' (AC4). Whether a customer
 * is invoiced is the customer's own setting, never its name. Within each group the customers are
 * in alphabetical order. An active customer is always shown, with 0 if nothing was weighed for it,
 * and an archived one only if it has weighings in the period.
 */
record PeriodTotals(List<CustomerLine> customers, Totals total) {

    /** One customer's line. */
    record CustomerLine(CustomerResponse customer, Totals totals) {}

    private static final Collator DANISH = Collator.getInstance(Locale.of("da", "DK"));

    static PeriodTotals of(List<CustomerResponse> customers, List<PeriodTotal> totals) {
        Map<UUID, Totals> byCustomer =
                totals.stream().collect(Collectors.toMap(PeriodTotal::customerId, Totals::of));
        List<CustomerLine> lines = customers.stream()
                .filter(customer -> !customer.archived() || byCustomer.containsKey(customer.id()))
                .map(customer -> new CustomerLine(customer, byCustomer.getOrDefault(customer.id(), Totals.NONE)))
                .sorted(Comparator.comparing((CustomerLine line) -> !line.customer().invoiced())
                        .thenComparing(line -> line.customer().name(), DANISH))
                .toList();
        // Every weighing belongs to a customer in the list, so the lines add up to the total.
        Totals total = lines.stream().map(CustomerLine::totals).reduce(Totals.NONE, Totals::plus);
        return new PeriodTotals(lines, total);
    }
}
