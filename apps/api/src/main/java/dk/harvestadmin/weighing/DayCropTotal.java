package dk.harvestadmin.weighing;

import java.time.LocalDate;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;

/**
 * One customer's weighings of one crop on one day, added up as in {@link PeriodTotal}. Every total
 * of a period is a sum of these (US-OV-01, US-OV-02, US-OV-05), so the totals always agree.
 */
public record DayCropTotal(LocalDate day, UUID cropId, PeriodTotal total) {

    /** The days added up per customer (US-OV-01), in the order each customer first appears. */
    public static List<PeriodTotal> perCustomer(Collection<DayCropTotal> days) {
        return addUp(days, day -> day.total().customerId()).values().stream().toList();
    }

    /** The days added up per crop and customer (US-OV-02), in the order each pair first appears. */
    public static List<CropPeriodTotal> perCropAndCustomer(Collection<DayCropTotal> days) {
        return addUp(days, day -> new CropAndCustomer(day.cropId(), day.total().customerId()))
                .entrySet()
                .stream()
                .map(entry -> new CropPeriodTotal(entry.getKey().cropId(), entry.getValue()))
                .toList();
    }

    private record CropAndCustomer(UUID cropId, UUID customerId) {}

    private static <K> Map<K, PeriodTotal> addUp(Collection<DayCropTotal> days, Function<DayCropTotal, K> key) {
        Map<K, PeriodTotal> totals = new LinkedHashMap<>();
        for (DayCropTotal day : days) {
            totals.merge(key.apply(day), day.total(), PeriodTotal::plus);
        }
        return totals;
    }
}
