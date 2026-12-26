package dk.harvestadmin.orders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The rules an order line keeps about its own values (US-BE-01, US-DH-01, US-VE-04). */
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

    /** US-DH-01 AC2 and AC4: the mark records when and by whom, and the ordered quantity stays. */
    @Test
    void markingHarvestedRecordsWhenAndByWhomAndKeepsTheOrderedQuantity() {
        OrderLine line = line(new Quantity(3, CRATE), null);
        UUID gardener = UUID.randomUUID();
        Instant at = Instant.parse("2030-07-31T06:00:00Z");

        line.setHarvested(true, gardener, at);

        assertThat(line.isHarvested()).isTrue();
        assertThat(line.getHarvestedBy()).isEqualTo(gardener);
        assertThat(line.getHarvestedAt()).isEqualTo(at);
        assertThat(line.quantity()).isEqualTo(new Quantity(3, CRATE));
    }

    /** US-DH-01 AC3. */
    @Test
    void markingNotHarvestedClearsTheMark() {
        OrderLine line = line(new Quantity(1, CRATE), null);
        line.setHarvested(true, UUID.randomUUID(), Instant.parse("2030-07-31T06:00:00Z"));

        line.setHarvested(false, UUID.randomUUID(), Instant.parse("2030-07-31T06:05:00Z"));

        assertThat(line.isHarvested()).isFalse();
        assertThat(line.getHarvestedBy()).isNull();
        assertThat(line.getHarvestedAt()).isNull();
    }

    /** A mark sent twice, e.g. again after a lost answer, keeps the first gardener and time. */
    @Test
    void markingHarvestedTwiceKeepsTheFirstMark() {
        OrderLine line = line(new Quantity(1, CRATE), null);
        UUID first = UUID.randomUUID();
        Instant firstAt = Instant.parse("2030-07-31T06:00:00Z");
        line.setHarvested(true, first, firstAt);

        line.setHarvested(true, UUID.randomUUID(), Instant.parse("2030-07-31T07:00:00Z"));

        assertThat(line.getHarvestedBy()).isEqualTo(first);
        assertThat(line.getHarvestedAt()).isEqualTo(firstAt);
    }

    /** US-VE-04: closing a partly weighed line, and undoing it. */
    @Test
    void closingALineCanBeUndoneAndClosingTwiceChangesNothing() {
        OrderLine line = line(new Quantity(3, CRATE), null);

        line.setClosed(true, UUID.randomUUID(), Instant.parse("2030-07-31T09:00:00Z"));
        line.setClosed(true, UUID.randomUUID(), Instant.parse("2030-07-31T09:05:00Z"));
        assertThat(line.isClosed()).isTrue();

        line.setClosed(false, UUID.randomUUID(), Instant.parse("2030-07-31T09:10:00Z"));
        assertThat(line.isClosed()).isFalse();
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
