package dk.harvestadmin.harvestplans;

import static dk.harvestadmin.harvestplans.HarvestPlanItemStatus.PAUSE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** #175: what is changed on one crop, and how "not sent" differs from "removed". */
class SingleItemChangeTests {

    private static final UUID CRATE = UUID.randomUUID();

    @Test
    void somethingMustBeChanged() {
        assertThatThrownBy(() -> new SingleItemChange(null, null, null, null))
                .isInstanceOf(InvalidValueException.class)
                .hasMessage(SingleItemChange.NOTHING_CHANGED);
    }

    @Test
    void onlyWhatIsSentIsSet() {
        SingleItemChange status = new SingleItemChange(PAUSE, null, null, null);
        assertThat(status.setsStatus()).isTrue();
        assertThat(status.setsQuantity()).isFalse();
        assertThat(status.setsNote()).isFalse();

        SingleItemChange quantity = new SingleItemChange(null, 3, CRATE, null);
        assertThat(quantity.setsStatus()).isFalse();
        assertThat(quantity.setsQuantity()).isTrue();
        assertThat(quantity.setsNote()).isFalse();
    }

    /** AC4: the quantity is one value, also when a status is sent with it. */
    @Test
    void aQuantityHasBothANumberInRangeAndAContainer() {
        assertThatThrownBy(() -> new SingleItemChange(PAUSE, 3, null, null)).isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> new SingleItemChange(PAUSE, null, CRATE, null))
                .isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> new SingleItemChange(null, 0, CRATE, null)).isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> new SingleItemChange(null, 1000, CRATE, null))
                .isInstanceOf(InvalidValueException.class);
    }

    /** AC6: a blank note is a change that removes the note, not a note that was not sent. */
    @Test
    void aBlankNoteIsAChange() {
        SingleItemChange blank = new SingleItemChange(null, null, null, "  ");

        assertThat(blank.setsNote()).isTrue();
        assertThat(blank.note()).isEmpty();
    }

    @Test
    void aNoteIsStrippedAndHasAtMost500Characters() {
        assertThat(new SingleItemChange(null, null, null, " Small leaves ").note()).isEqualTo("Small leaves");
        assertThat(new SingleItemChange(null, null, null, "a".repeat(500)).note()).hasSize(500);
        assertThatThrownBy(() -> new SingleItemChange(null, null, null, "a".repeat(501)))
                .isInstanceOf(InvalidValueException.class);
    }
}
