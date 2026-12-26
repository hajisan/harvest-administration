package dk.harvestadmin.customers;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.EnumSet;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The palette's rule for the first free colour (US-MD-07, BR-14), without Spring or a database. */
class TagColourTests {

    @Test
    void paletteHasEightColoursInTheDesignSystemsOrder() {
        assertThat(TagColour.values())
                .containsExactly(
                        TagColour.BLAABAER,
                        TagColour.KOBBER,
                        TagColour.HINDBAER,
                        TagColour.FJORD,
                        TagColour.LYNG,
                        TagColour.MULD,
                        TagColour.HIMMEL,
                        TagColour.SOLSIKKE);
    }

    /** AC2: with no colours taken, a new customer gets the palette's first colour. */
    @Test
    void firstFreeColourIsTheFirstInThePaletteWhenNoneAreTaken() {
        assertThat(TagColour.firstFree(List.of())).contains(TagColour.BLAABAER);
    }

    /** AC2: the colour no other active customer has, in palette order, also after a gap. */
    @Test
    void firstFreeColourSkipsTakenColoursInPaletteOrder() {
        assertThat(TagColour.firstFree(List.of(TagColour.BLAABAER, TagColour.HINDBAER)))
                .contains(TagColour.KOBBER);
        assertThat(TagColour.firstFree(List.of(TagColour.BLAABAER, TagColour.KOBBER, TagColour.HINDBAER)))
                .contains(TagColour.FJORD);
    }

    /** AC4: with eight active customers, there is no colour left for a ninth. */
    @Test
    void noColourIsFreeWhenAllEightAreTaken() {
        assertThat(TagColour.firstFree(EnumSet.allOf(TagColour.class))).isEmpty();
    }
}
