package dk.harvestadmin.unweighedlines;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** US-MO-04: the rules of a line without a weighing's own values. All figures are made up. */
class UnweighedLineTests {

    private static final UUID CUSTOMER = UUID.randomUUID();

    /** AC1: 3 at 200 kr. per piece is 600 kr. */
    @Test
    void amountIsQuantityTimesUnitPrice() {
        assertThat(line("Bucket of flowers", 3, "200").amount()).isEqualByComparingTo("600.00");
    }

    /** The amount is exact in øre: nothing is rounded, also for prices with øre and large quantities. */
    @Test
    void amountIsExactInOreWithoutRounding() {
        assertThat(UnweighedLine.amountOf(3, new BigDecimal("0.33"))).isEqualTo(new BigDecimal("0.99"));
        assertThat(UnweighedLine.amountOf(7, new BigDecimal("12.35"))).isEqualTo(new BigDecimal("86.45"));
        assertThat(UnweighedLine.amountOf(9_999, new BigDecimal("99999999.99")))
                .isEqualTo(new BigDecimal("999899999900.01"));
        assertThat(line("Bucket of flowers", 3, "200").getUnitPrice()).isEqualTo(new BigDecimal("200.00"));
    }

    /** A price of 0 kr. is allowed, e.g. a gift that should be on the statement. */
    @Test
    void zeroPriceIsAllowed() {
        assertThat(line("Gift", 1, "0").amount()).isEqualByComparingTo("0.00");
    }

    /** AC7: a missing text is rejected with a clear message. */
    @Test
    void missingTextIsRejected() {
        assertThatThrownBy(() -> line("  ", 1, "10")).isInstanceOf(InvalidValueException.class)
                .hasMessageContaining("text");
        assertThatThrownBy(() -> line(null, 1, "10")).isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> line("x".repeat(101), 1, "10")).isInstanceOf(InvalidValueException.class);
        assertThat(line("  Bucket of flowers ", 1, "10").getDescription()).isEqualTo("Bucket of flowers");
    }

    /** AC7: a quantity below 1 is rejected with a clear message. */
    @Test
    void quantityBelowOneIsRejected() {
        assertThatThrownBy(() -> line("Bucket", 0, "10")).isInstanceOf(InvalidValueException.class)
                .hasMessageContaining("quantity");
        assertThatThrownBy(() -> line("Bucket", -2, "10")).isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> line("Bucket", null, "10")).isInstanceOf(InvalidValueException.class);
    }

    /** AC7: a negative price per piece is rejected with a clear message, and so are fractions of øre. */
    @Test
    void negativePricePerPieceIsRejected() {
        assertThatThrownBy(() -> line("Bucket", 1, "-0.01")).isInstanceOf(InvalidValueException.class)
                .hasMessageContaining("price per piece");
        assertThatThrownBy(() -> line("Bucket", 1, "1.005")).isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> line("Bucket", 1, null)).isInstanceOf(InvalidValueException.class);
    }

    /** AC5: a change replaces the values and keeps the day and where it was registered. */
    @Test
    void changeKeepsTheDayAndTheSource() {
        UnweighedLine line = line("Bucket of flowers", 3, "200");

        line.change(new UnweighedLineValues(CUSTOMER, "Two buckets", 2, new BigDecimal("150")), UUID.randomUUID(),
                Instant.parse("2030-03-12T10:00:00Z"));

        assertThat(line.amount()).isEqualByComparingTo("300.00");
        assertThat(line.getDescription()).isEqualTo("Two buckets");
        assertThat(line.getLineDate()).isEqualTo(LocalDate.parse("2030-03-12"));
        assertThat(line.getSource()).isEqualTo(UnweighedLineSource.VEJNING);
    }

    private static UnweighedLine line(String text, Integer quantity, String unitPrice) {
        return new UnweighedLine(
                UUID.randomUUID(),
                UUID.randomUUID(),
                UnweighedLineSource.VEJNING,
                LocalDate.parse("2030-03-12"),
                new UnweighedLineValues(CUSTOMER, text, quantity, unitPrice == null ? null : new BigDecimal(unitPrice)),
                UUID.randomUUID(),
                Instant.parse("2030-03-12T09:00:00Z"));
    }
}
