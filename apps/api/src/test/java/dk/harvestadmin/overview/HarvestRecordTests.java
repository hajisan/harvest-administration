package dk.harvestadmin.overview;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.crops.CategoryResponse;
import dk.harvestadmin.crops.CropResponse;
import dk.harvestadmin.customers.CustomerResponse;
import dk.harvestadmin.customers.TagColour;
import dk.harvestadmin.weighing.DayCropTotal;
import dk.harvestadmin.weighing.PeriodTotal;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** US-OV-05: how the harvest record is put together from the day totals. All names and figures are made up. */
class HarvestRecordTests {

    private static final CustomerResponse RESTAURANT_B = customer("Restaurant B", true);
    private static final CustomerResponse RESTAURANT_A = customer("Restaurant A", true);
    private static final CustomerResponse FARM_SHOP = customer("Farm Shop", false);
    private static final CategoryResponse SALADS = new CategoryResponse(UUID.randomUUID(), "Salads");
    private static final CategoryResponse CABBAGES = new CategoryResponse(UUID.randomUUID(), "Cabbages");
    private static final CropResponse SPINACH = crop("Spinach", null, SALADS);
    private static final CropResponse ROCKET = crop("Rocket", null, SALADS);
    private static final CropResponse KALE_RED = crop("Kale", "Red", CABBAGES);
    private static final CropResponse KALE = crop("Kale", null, CABBAGES);
    private static final HarvestRecord.Head HEAD = new HarvestRecord.Head(
            "Test Farm", "12345", LocalDate.parse("2030-03-01"), LocalDate.parse("2030-03-31"),
            LocalDate.parse("2030-04-02"));

    /** AC1: per week and customer, the crops grouped by category, with the grams per day. */
    @Test
    void groupsWeighingsPerWeekAndCustomerWithCategoriesAsRows() {
        HarvestRecord record = record(
                day("2030-03-12", SPINACH, RESTAURANT_A, 800),
                day("2030-03-05", KALE, RESTAURANT_B, 1_000),
                day("2030-03-04", KALE, RESTAURANT_A, 2_000),
                day("2030-03-06", KALE_RED, RESTAURANT_A, 300),
                day("2030-03-04", ROCKET, RESTAURANT_A, 150),
                day("2030-03-06", SPINACH, FARM_SHOP, 400));

        // Week 10 (4 to 10 March) for A, B and the farm shop in the overview's order, then week 11 for A.
        assertThat(record.sections())
                .extracting(section -> section.week() + " " + section.customer().name())
                .containsExactly("10 Restaurant A", "10 Restaurant B", "10 Farm Shop", "11 Restaurant A");
        HarvestRecord.Section week10A = record.sections().getFirst();
        assertThat(week10A.monday()).isEqualTo(LocalDate.parse("2030-03-04"));
        assertThat(week10A.weekYear()).isEqualTo(2030);
        assertThat(week10A.categories())
                .extracting(HarvestRecord.CategoryGroup::name)
                .containsExactly("Cabbages", "Salads");
        assertThat(week10A.categories().getFirst().crops())
                .extracting(row -> row.name() + (row.variety() == null ? "" : ", " + row.variety()))
                .containsExactly("Kale", "Kale, Red");
        assertThat(week10A.categories().getFirst().crops().getFirst().days())
                .containsExactly(new HarvestRecord.DayGrams(LocalDate.parse("2030-03-04"), 2_000));
    }

    /** AC1: a total per row, per category and per section, and the summary of the period. */
    @Test
    void sumsEachRowCategoryAndSection() {
        HarvestRecord record = record(
                day("2030-03-05", KALE, RESTAURANT_A, 1_000),
                day("2030-03-04", KALE, RESTAURANT_A, 2_500),
                day("2030-03-04", ROCKET, RESTAURANT_A, 150),
                day("2030-03-12", ROCKET, RESTAURANT_A, 50));

        HarvestRecord.Section week10 = record.sections().getFirst();
        HarvestRecord.CropRow kale = week10.categories().getFirst().crops().getFirst();
        assertThat(kale.days())
                .extracting(HarvestRecord.DayGrams::day)
                .containsExactly(LocalDate.parse("2030-03-04"), LocalDate.parse("2030-03-05"));
        assertThat(kale.netGrams()).isEqualTo(3_500);
        assertThat(week10.categories()).extracting(HarvestRecord.CategoryGroup::netGrams).containsExactly(3_500L, 150L);
        assertThat(week10.netGrams()).isEqualTo(3_650);
        assertThat(record.totals().total().netGrams()).isEqualTo(3_700);
    }

    /** AC3: the summary is the overview's totals for the same period. */
    @Test
    void summaryIsTheOverviewsTotalsPerCustomer() {
        List<DayCropTotal> days = List.of(
                day("2030-03-05", KALE, RESTAURANT_B, 1_000),
                day("2030-03-04", KALE, RESTAURANT_A, 2_000),
                day("2030-03-20", ROCKET, RESTAURANT_A, 300));
        List<CustomerResponse> customers = List.of(RESTAURANT_A, RESTAURANT_B, FARM_SHOP);

        HarvestRecord record = HarvestRecord.of(HEAD, customers, crops(), categories(), days);

        assertThat(record.totals()).isEqualTo(PeriodTotals.of(customers, DayCropTotal.perCustomer(days)));
        assertThat(record.totals().customers())
                .extracting(line -> line.customer().name() + " " + line.totals().netGrams())
                .containsExactly("Restaurant A 2300", "Restaurant B 1000", "Farm Shop 0");
    }

    /** BR-07: a week across the edge of the period only has the days that were asked for. */
    @Test
    void weekAcrossTheEdgeOfThePeriodIsOneSectionWithItsDays() {
        // 31 March 2030 is a Sunday in week 13, which began on Monday 25 March.
        HarvestRecord record = record(day("2030-03-31", KALE, RESTAURANT_A, 700));

        assertThat(record.sections()).singleElement().satisfies(section -> {
            assertThat(section.week()).isEqualTo(13);
            assertThat(section.monday()).isEqualTo(LocalDate.parse("2030-03-25"));
            assertThat(section.netGrams()).isEqualTo(700);
        });
    }

    /** ISO weeks: the first days of January can belong to the previous year's last week. */
    @Test
    void weekNumberIsTheIsoWeekOfItsYear() {
        // Friday 1 January 2027 is in week 53 of 2026.
        HarvestRecord record = record(day("2027-01-01", KALE, RESTAURANT_A, 100));

        assertThat(record.sections().getFirst().weekYear()).isEqualTo(2026);
        assertThat(record.sections().getFirst().week()).isEqualTo(53);
    }

    @Test
    void headIsKeptAsGiven() {
        assertThat(record().head()).isEqualTo(HEAD);
        assertThat(record().sections()).isEmpty();
    }

    private static HarvestRecord record(DayCropTotal... days) {
        return HarvestRecord.of(
                HEAD, List.of(RESTAURANT_B, FARM_SHOP, RESTAURANT_A), crops(), categories(), List.of(days));
    }

    private static List<CropResponse> crops() {
        return List.of(SPINACH, ROCKET, KALE_RED, KALE);
    }

    private static List<CategoryResponse> categories() {
        return List.of(SALADS, CABBAGES);
    }

    private static DayCropTotal day(String day, CropResponse crop, CustomerResponse customer, long grams) {
        return new DayCropTotal(
                LocalDate.parse(day),
                crop.id(),
                new PeriodTotal(customer.id(), 1, grams, BigDecimal.ZERO.setScale(2), 0, 0));
    }

    private static CustomerResponse customer(String name, boolean invoiced) {
        return new CustomerResponse(UUID.randomUUID(), name, invoiced, false, false, TagColour.BLAABAER);
    }

    private static CropResponse crop(String name, String variety, CategoryResponse category) {
        return new CropResponse(UUID.randomUUID(), name, variety, category.id(), null, null, null, List.of(), false);
    }
}
