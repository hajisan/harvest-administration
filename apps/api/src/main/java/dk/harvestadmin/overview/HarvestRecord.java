package dk.harvestadmin.overview;

import dk.harvestadmin.crops.CategoryResponse;
import dk.harvestadmin.crops.CropResponse;
import dk.harvestadmin.customers.CustomerResponse;
import dk.harvestadmin.weighing.DayCropTotal;
import java.text.Collator;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.IsoFields;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The harvest record for the organic inspection (US-OV-05): the net weight per crop and day, in one
 * section per week and customer, like the farm's weekly tabs in the spreadsheet that the inspection
 * accepts today. Within a section the crops are grouped by category, each with its days and its
 * total.
 *
 * <p>It is built from the same day totals as the overview (US-OV-01, US-OV-02), so the summary per
 * customer is the overview's for the same period, deleted weighings never count, and weighings
 * marked free or missing a price count in the weight like any other. A week across the edge of the
 * period only has its days inside the period (BR-07).
 *
 * <p>Sections come week by week, and within a week the customers in the overview's order. Categories
 * are sorted by name and crops by name and variety, in Danish, as the master data lists them.
 */
record HarvestRecord(Head head, PeriodTotals totals, List<Section> sections) {

    /** The farm, the period and the day the record was made (AC1). */
    record Head(String organisationName, String organicCertNumber, LocalDate from, LocalDate to, LocalDate madeOn) {}

    /** One customer's weighings in one ISO week. */
    record Section(
            int weekYear, int week, LocalDate monday, CustomerResponse customer, List<CategoryGroup> categories,
            long netGrams) {}

    /** The crops of one category weighed in the section. */
    record CategoryGroup(String name, List<CropRow> crops, long netGrams) {}

    /** One crop: the net grams of each day it was weighed, and its total. */
    record CropRow(UUID cropId, String name, String variety, List<DayGrams> days, long netGrams) {}

    /** The net grams of one crop for one customer on one day. */
    record DayGrams(LocalDate day, long netGrams) {}

    private record SectionKey(LocalDate monday, UUID customerId) {}

    private static final Collator DANISH = Collator.getInstance(Locale.of("da", "DK"));

    private static final Comparator<CropResponse> BY_NAME_AND_VARIETY = Comparator.comparing(
                    CropResponse::name, DANISH)
            .thenComparing(crop -> Objects.requireNonNullElse(crop.variety(), ""), DANISH)
            .thenComparing(CropResponse::id);

    private static final Comparator<CategoryResponse> BY_CATEGORY_NAME =
            Comparator.comparing(CategoryResponse::name, DANISH).thenComparing(CategoryResponse::id);

    static HarvestRecord of(
            Head head,
            List<CustomerResponse> customers,
            List<CropResponse> crops,
            List<CategoryResponse> categories,
            List<DayCropTotal> days) {
        PeriodTotals totals = PeriodTotals.of(customers, DayCropTotal.perCustomer(days));
        List<UUID> customerOrder = totals.customers().stream()
                .map(line -> line.customer().id())
                .toList();
        Map<UUID, CustomerResponse> customerById = byId(customers, CustomerResponse::id);
        Map<UUID, CropResponse> cropById = byId(crops, CropResponse::id);
        Map<UUID, CategoryResponse> categoryById = byId(categories, CategoryResponse::id);

        Comparator<SectionKey> weekThenCustomer = Comparator.comparing(SectionKey::monday)
                .thenComparing(key -> customerOrder.indexOf(key.customerId()));
        Map<SectionKey, List<DayCropTotal>> bySection = days.stream()
                .collect(Collectors.groupingBy(
                        day -> new SectionKey(day.day().with(DayOfWeek.MONDAY), day.total().customerId()),
                        () -> new TreeMap<>(weekThenCustomer),
                        Collectors.toList()));
        List<Section> sections = bySection.entrySet().stream()
                .map(entry -> section(
                        entry.getKey(),
                        known(customerById, entry.getKey().customerId()),
                        entry.getValue(),
                        cropById,
                        categoryById))
                .toList();
        return new HarvestRecord(head, totals, sections);
    }

    private static Section section(
            SectionKey key,
            CustomerResponse customer,
            List<DayCropTotal> days,
            Map<UUID, CropResponse> cropById,
            Map<UUID, CategoryResponse> categoryById) {
        Map<CropResponse, List<DayCropTotal>> byCrop = days.stream()
                .collect(Collectors.groupingBy(
                        day -> known(cropById, day.cropId()),
                        () -> new TreeMap<>(BY_NAME_AND_VARIETY),
                        Collectors.toList()));
        Map<CategoryResponse, List<CropRow>> byCategory = new TreeMap<>(BY_CATEGORY_NAME);
        byCrop.forEach((crop, cropDays) -> byCategory
                .computeIfAbsent(known(categoryById, crop.categoryId()), category -> new ArrayList<>())
                .add(row(crop, cropDays)));
        List<CategoryGroup> groups = byCategory.entrySet().stream()
                .map(entry -> new CategoryGroup(
                        entry.getKey().name(),
                        entry.getValue(),
                        entry.getValue().stream().mapToLong(CropRow::netGrams).sum()))
                .toList();
        return new Section(
                key.monday().get(IsoFields.WEEK_BASED_YEAR),
                key.monday().get(IsoFields.WEEK_OF_WEEK_BASED_YEAR),
                key.monday(),
                customer,
                groups,
                groups.stream().mapToLong(CategoryGroup::netGrams).sum());
    }

    private static CropRow row(CropResponse crop, List<DayCropTotal> days) {
        List<DayGrams> grams = days.stream()
                .map(day -> new DayGrams(day.day(), day.total().netGrams()))
                .sorted(Comparator.comparing(DayGrams::day))
                .toList();
        return new CropRow(
                crop.id(), crop.name(), crop.variety(), grams, grams.stream().mapToLong(DayGrams::netGrams).sum());
    }

    private static <T> Map<UUID, T> byId(List<T> values, Function<T, UUID> id) {
        return values.stream().collect(Collectors.toMap(id, Function.identity()));
    }

    /** Every weighing's crop, customer and category belong to the organisation, so a miss is a bug. */
    private static <T> T known(Map<UUID, T> values, UUID id) {
        T value = values.get(id);
        if (value == null) {
            throw new IllegalStateException("Unknown id " + id + " in the harvest record");
        }
        return value;
    }
}
