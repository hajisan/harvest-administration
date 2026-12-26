package dk.harvestadmin.overview;

import dk.harvestadmin.weighing.CropPeriodTotal;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * The overview of a period per crop (US-OV-02): one line per crop weighed in the period, with its
 * totals per customer and in total. A crop with several prices in the period is still one line:
 * lines per price belong to the monthly statement (US-MO-01).
 *
 * <p>Each cell is the sum of amounts rounded per weighing (BR-06), so a customer's cells add up to
 * the customer's card in {@link PeriodTotals} exactly. The web app names, sorts and filters the
 * lines, because it already has the crops and categories.
 */
record CropTotals(List<CropLine> crops) {

    /** One customer's weighings of the crop. */
    record CustomerCell(UUID customerId, Totals totals) {}

    /** One crop: the customers it was weighed for and the crop's total. */
    record CropLine(UUID cropId, List<CustomerCell> customers, Totals total) {}

    static CropTotals of(List<CropPeriodTotal> totals) {
        Map<UUID, List<CropPeriodTotal>> byCrop =
                totals.stream().collect(Collectors.groupingBy(CropPeriodTotal::cropId, TreeMap::new, Collectors.toList()));
        List<CropLine> lines = byCrop.entrySet().stream()
                .map(entry -> line(entry.getKey(), entry.getValue()))
                .toList();
        return new CropTotals(lines);
    }

    private static CropLine line(UUID cropId, List<CropPeriodTotal> totals) {
        List<CustomerCell> cells = totals.stream()
                .map(total -> new CustomerCell(total.total().customerId(), Totals.of(total.total())))
                .sorted(Comparator.comparing(CustomerCell::customerId))
                .toList();
        Totals total = cells.stream().map(CustomerCell::totals).reduce(Totals.NONE, Totals::plus);
        return new CropLine(cropId, cells, total);
    }
}
