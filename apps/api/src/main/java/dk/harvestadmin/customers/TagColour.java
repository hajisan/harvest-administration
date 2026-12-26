package dk.harvestadmin.customers;

import java.util.Arrays;
import java.util.Collection;
import java.util.Optional;

/**
 * The fixed palette of a customer's tag (CustomerTag in the design system, US-MD-07). The web app
 * draws each key. The order is the palette's: the first free colour is the first one here that no
 * active customer has. Solsikke comes last, because it is close to the warning yellow.
 */
public enum TagColour {
    BLAABAER,
    KOBBER,
    HINDBAER,
    FJORD,
    LYNG,
    MULD,
    HIMMEL,
    SOLSIKKE;

    /** The first colour in palette order that is not taken, or empty when all eight are. */
    static Optional<TagColour> firstFree(Collection<TagColour> taken) {
        return Arrays.stream(values()).filter(colour -> !taken.contains(colour)).findFirst();
    }
}
