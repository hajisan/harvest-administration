package dk.harvestadmin.spreadsheetimport;

import dk.harvestadmin.prices.ImportedPrice;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

/**
 * Derives the default price periods of each crop from the prices typed in the week sheets
 * (US-IM-01). The weighings keep the price of their own row (BR-04), so the periods only decide
 * which price the app uses from now on and for prices set later.
 *
 * <p>Weeks in a row with the same price are one period, from Monday of its first week until the
 * day before the next price starts. A week without a price continues the price before it, as a
 * price does in the app (US-PR-01). The last period has no end.
 *
 * <p>The customers may have different prices for a crop in the same week. The default price is
 * then the price that covers the most grams that week. With equal grams it is the price of the
 * week before if that is one of them, and otherwise the lowest. Each such week is reported, so the
 * head gardener can check it.
 */
final class PricePeriods {

    /** A week where the customers had different prices, and the price chosen as the default. */
    record Conflict(String crop, LocalDate monday, Map<String, BigDecimal> priceByCustomer, BigDecimal chosen) {}

    /**
     * @param byCrop the periods of each crop that has a price, oldest first
     * @param conflicts the weeks where the customers had different prices
     */
    record Result(Map<String, List<ImportedPrice>> byCrop, List<Conflict> conflicts) {}

    private PricePeriods() {}

    static Result derive(List<WeekPrice> prices) {
        Map<String, TreeMap<LocalDate, List<WeekPrice>>> byCropAndWeek = new LinkedHashMap<>();
        for (WeekPrice price : prices) {
            byCropAndWeek
                    .computeIfAbsent(price.crop(), crop -> new TreeMap<>())
                    .computeIfAbsent(price.monday(), monday -> new ArrayList<>())
                    .add(price);
        }
        Map<String, List<ImportedPrice>> byCrop = new LinkedHashMap<>();
        List<Conflict> conflicts = new ArrayList<>();
        byCropAndWeek.forEach((crop, weeks) -> byCrop.put(crop, periodsOf(crop, weeks, conflicts)));
        return new Result(byCrop, conflicts);
    }

    private static List<ImportedPrice> periodsOf(
            String crop, TreeMap<LocalDate, List<WeekPrice>> weeks, List<Conflict> conflicts) {
        List<LocalDate> starts = new ArrayList<>();
        List<BigDecimal> amounts = new ArrayList<>();
        BigDecimal previous = null;
        for (Map.Entry<LocalDate, List<WeekPrice>> week : weeks.entrySet()) {
            BigDecimal chosen = chosenPrice(week.getValue(), previous);
            if (distinctPrices(week.getValue()) > 1) {
                conflicts.add(new Conflict(crop, week.getKey(), priceByCustomer(week.getValue()), chosen));
            }
            if (previous == null || chosen.compareTo(previous) != 0) {
                starts.add(week.getKey());
                amounts.add(chosen);
                previous = chosen;
            }
        }
        List<ImportedPrice> periods = new ArrayList<>();
        for (int i = 0; i < starts.size(); i++) {
            LocalDate lastDay = i + 1 < starts.size() ? starts.get(i + 1).minusDays(1) : null;
            periods.add(new ImportedPrice(starts.get(i), lastDay, amounts.get(i)));
        }
        return periods;
    }

    /** The price with the most grams, then the previous week's price, then the lowest. */
    private static BigDecimal chosenPrice(List<WeekPrice> week, BigDecimal previous) {
        Map<BigDecimal, Long> gramsByPrice = week.stream()
                .collect(Collectors.groupingBy(
                        price -> price.pricePerKg().stripTrailingZeros(), Collectors.summingLong(WeekPrice::grams)));
        long most = gramsByPrice.values().stream().max(Long::compare).orElseThrow();
        List<BigDecimal> candidates = gramsByPrice.entrySet().stream()
                .filter(entry -> entry.getValue() == most)
                .map(Map.Entry::getKey)
                .sorted()
                .toList();
        BigDecimal chosen = candidates.stream()
                .filter(candidate -> previous != null && candidate.compareTo(previous) == 0)
                .findFirst()
                .orElse(candidates.getFirst());
        return chosen.setScale(2);
    }

    private static long distinctPrices(List<WeekPrice> week) {
        return week.stream().map(price -> price.pricePerKg().stripTrailingZeros()).distinct().count();
    }

    private static Map<String, BigDecimal> priceByCustomer(List<WeekPrice> week) {
        Map<String, BigDecimal> byCustomer = new LinkedHashMap<>();
        week.stream()
                .sorted(Comparator.comparing(WeekPrice::customer))
                .forEach(price -> byCustomer.put(price.customer(), price.pricePerKg()));
        return byCustomer;
    }
}
