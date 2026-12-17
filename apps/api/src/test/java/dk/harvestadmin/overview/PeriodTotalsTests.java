package dk.harvestadmin.overview;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.customers.CustomerResponse;
import dk.harvestadmin.customers.TagColour;
import dk.harvestadmin.weighing.PeriodTotal;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** US-OV-01: how the customers' totals are put together for the overview. */
class PeriodTotalsTests {

    private static final CustomerResponse RESTAURANT_B = customer("Restaurant B", true, false);
    private static final CustomerResponse RESTAURANT_A = customer("Restaurant A", true, false);
    private static final CustomerResponse FARM_SHOP = customer("Ågården", false, false);
    private static final CustomerResponse OLD_CUSTOMER = customer("Old Restaurant", true, true);

    /** AC4: whether the customer is invoiced decides it, not the name. */
    @Test
    void customersNotInvoicedComeAfterTheInvoicedEachInAlphabeticalOrder() {
        CustomerResponse invoicedShopName = customer("Gårdbutik", true, false);

        PeriodTotals totals =
                PeriodTotals.of(List.of(FARM_SHOP, RESTAURANT_B, invoicedShopName, RESTAURANT_A), List.of());

        assertThat(totals.customers())
                .extracting(line -> line.customer().name())
                .containsExactly("Gårdbutik", "Restaurant A", "Restaurant B", "Ågården");
    }

    @Test
    void activeCustomerWithoutWeighingsIsShownWithZero() {
        PeriodTotals totals = PeriodTotals.of(List.of(RESTAURANT_A), List.of());

        assertThat(totals.customers()).singleElement().satisfies(line -> assertThat(line.totals())
                .isEqualTo(Totals.NONE));
    }

    @Test
    void archivedCustomerIsOnlyShownWithWeighingsInThePeriod() {
        CustomerResponse otherArchived = customer("Closed Restaurant", true, true);

        PeriodTotals totals = PeriodTotals.of(
                List.of(OLD_CUSTOMER, otherArchived, RESTAURANT_A), List.of(total(OLD_CUSTOMER, 500, "10.00", 0)));

        assertThat(totals.customers())
                .extracting(line -> line.customer().name())
                .containsExactly("Old Restaurant", "Restaurant A");
    }

    /** AC1: the total is all customers together, the farm shop included. */
    @Test
    void totalAddsUpTheCustomersAndTheirWeighingsMissingAPrice() {
        PeriodTotals totals = PeriodTotals.of(
                List.of(RESTAURANT_A, RESTAURANT_B, FARM_SHOP),
                List.of(
                        total(RESTAURANT_A, 12_400, "1480.00", 0),
                        total(RESTAURANT_B, 9_800, "1120.50", 1_300),
                        total(FARM_SHOP, 3_100, "45.00", 0)));

        assertThat(totals.total().netGrams()).isEqualTo(25_300);
        assertThat(totals.total().amount()).isEqualByComparingTo("2645.50");
        assertThat(totals.total().weighings()).isEqualTo(3);
        assertThat(totals.total().missingPriceWeighings()).isEqualTo(1);
        assertThat(totals.total().missingPriceGrams()).isEqualTo(1_300);
    }

    @Test
    void periodWithoutWeighingsTotalsZero() {
        PeriodTotals totals = PeriodTotals.of(List.of(RESTAURANT_A), List.of());

        assertThat(totals.total().amount()).isEqualTo(new BigDecimal("0.00"));
        assertThat(totals.total().netGrams()).isZero();
    }

    private static CustomerResponse customer(String name, boolean invoiced, boolean archived) {
        return new CustomerResponse(UUID.randomUUID(), name, invoiced, false, archived, TagColour.BLAABAER);
    }

    private static PeriodTotal total(CustomerResponse customer, long grams, String amount, long missingGrams) {
        return new PeriodTotal(customer.id(), 1, grams, new BigDecimal(amount), missingGrams > 0 ? 1 : 0, missingGrams);
    }
}
