package dk.harvestadmin.orders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The rules an order line keeps about its own values (US-BE-01). */
class OrderLineTests {

    private static final UUID CRATE = UUID.randomUUID();

    @Test
    void storesNumberTimesContainerAndATrimmedNote() {
        OrderLine line = line(new Quantity(2, CRATE), "  Small leaves only ");

        assertThat(line.quantity()).isEqualTo(new Quantity(2, CRATE));
        assertThat(line.getNote()).isEqualTo("Small leaves only");
    }

    @Test
    void aBlankNoteIsNoNote() {
        assertThat(line(new Quantity(1, CRATE), "   ").getNote()).isNull();
    }

    @Test
    void aLineHasFromOneTo999Containers() {
        assertThatThrownBy(() -> line(new Quantity(0, CRATE), null)).isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> line(new Quantity(1_000, CRATE), null)).isInstanceOf(InvalidValueException.class);
        assertThat(line(new Quantity(999, CRATE), null).getContainerCount()).isEqualTo(999);
    }

    @Test
    void aNoteHasAtMost500Characters() {
        assertThatThrownBy(() -> line(new Quantity(1, CRATE), "x".repeat(501)))
                .isInstanceOf(InvalidValueException.class);
    }

    @Test
    void savingTheSameQuantityAndNoteChangesNothing() {
        OrderLine line = line(new Quantity(2, CRATE), "Note");

        assertThat(line.has(new Quantity(2, CRATE), " Note ")).isTrue();
        assertThat(line.has(new Quantity(3, CRATE), "Note")).isFalse();
        assertThat(line.has(new Quantity(2, CRATE), null)).isFalse();
    }

    private static OrderLine line(Quantity quantity, String note) {
        return new OrderLine(
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                LocalDate.of(2030, 7, 31),
                quantity,
                note,
                UUID.randomUUID(),
                Instant.parse("2030-07-31T08:00:00Z"));
    }
}
