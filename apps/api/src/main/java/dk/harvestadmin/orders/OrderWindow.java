package dk.harvestadmin.orders;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Stream;

/**
 * The days kitchens can order for. The rule is kept here only, so it is easy to change (decided on
 * US-BE-01): orders are for Monday to Saturday, and a day is open from today onwards. Earlier days
 * and closed weeks are read-only. The web app shows what the API says is open.
 */
final class OrderWindow {

    static final String NOT_AN_ORDER_DAY = "Orders are for Monday to Saturday";
    static final String DAY_CLOSED = "The day is over and its orders can no longer be changed";

    private static final int ORDER_DAYS_PER_WEEK = 6;

    private OrderWindow() {}

    /** Monday to Saturday of the week that starts on the Monday. */
    static List<LocalDate> orderDays(LocalDate monday) {
        return Stream.iterate(monday, day -> day.plusDays(1)).limit(ORDER_DAYS_PER_WEEK).toList();
    }

    /** Whether orders can be made for the day at all: Monday to Saturday. */
    static boolean isOrderDay(LocalDate day) {
        return day.getDayOfWeek() != DayOfWeek.SUNDAY;
    }

    /** Whether kitchens can still order, change or cancel for the day on the given today. */
    static boolean isOpen(LocalDate day, LocalDate today) {
        return isOrderDay(day) && !day.isBefore(today);
    }
}
