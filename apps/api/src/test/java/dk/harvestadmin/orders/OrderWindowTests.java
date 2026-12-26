package dk.harvestadmin.orders;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** The days kitchens can order for (decided on US-BE-01). Wednesday 31 July 2030 is "today". */
class OrderWindowTests {

    private static final LocalDate MONDAY = LocalDate.of(2030, 7, 29);
    private static final LocalDate TODAY = LocalDate.of(2030, 7, 31);

    @Test
    void theWeekHasOrderDaysFromMondayToSaturday() {
        assertThat(OrderWindow.orderDays(MONDAY))
                .containsExactly(
                        MONDAY,
                        MONDAY.plusDays(1),
                        MONDAY.plusDays(2),
                        MONDAY.plusDays(3),
                        MONDAY.plusDays(4),
                        MONDAY.plusDays(5));
    }

    @Test
    void sundayIsNotAnOrderDay() {
        assertThat(OrderWindow.isOrderDay(MONDAY.plusDays(6))).isFalse();
        assertThat(OrderWindow.isOpen(MONDAY.plusDays(6), TODAY)).isFalse();
    }

    @Test
    void daysBeforeTodayAreClosedAndTodayOnwardsIsOpen() {
        assertThat(OrderWindow.isOpen(MONDAY, TODAY)).isFalse();
        assertThat(OrderWindow.isOpen(TODAY.minusDays(1), TODAY)).isFalse();
        assertThat(OrderWindow.isOpen(TODAY, TODAY)).isTrue();
        assertThat(OrderWindow.isOpen(MONDAY.plusDays(5), TODAY)).isTrue();
        assertThat(OrderWindow.isOpen(MONDAY.plusDays(7), TODAY)).isTrue();
    }
}
