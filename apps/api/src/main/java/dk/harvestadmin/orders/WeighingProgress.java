package dk.harvestadmin.orders;

import dk.harvestadmin.containers.ContainerConversion;
import dk.harvestadmin.containers.Fraction;
import java.util.Collection;
import java.util.Optional;

/**
 * How much of a harvested order line is weighed (US-VE-04 AC2, docs/design/data-model.md): the
 * containers of the line's weighings, converted to the ordered container (D9). Two half crates
 * count as one crate when "Half crate" counts as ½ "Crate". A weighing without a container, or in a
 * container that cannot be converted, counts no containers, but the line is still partly weighed.
 *
 * @param state where the line is between harvested and weighed
 * @param weighed the ordered container's number that is weighed, exact
 */
record WeighingProgress(State state, Fraction weighed) {

    /** The order line's state in Vejning. Derived, never stored. */
    enum State {
        /** Harvested, and nothing weighed on it yet. */
        NOT_WEIGHED,
        /** Some of it weighed, less than ordered. */
        PARTLY_WEIGHED,
        /** All of it, or more, weighed, or closed by the gardener with less weighed. */
        WEIGHED
    }

    /**
     * The progress of a line ordered as {@code ordered}, with the weighings made on it, and whether
     * the gardener has closed it.
     *
     * @param weighings the number and container of each weighing; a {@code null} container for one
     *     weighed without a container
     */
    static WeighingProgress of(
            Quantity ordered, Collection<Quantity> weighings, boolean closed, ContainerConversion conversion) {
        Fraction weighed = Fraction.ZERO;
        for (Quantity weighing : weighings) {
            Optional<Fraction> converted = weighing.containerId() == null
                    ? Optional.empty()
                    : conversion.convert(weighing.containerCount(), weighing.containerId(), ordered.containerId());
            if (converted.isPresent()) {
                weighed = weighed.plus(converted.get());
            }
        }
        return new WeighingProgress(stateOf(ordered, weighings, closed, weighed), weighed);
    }

    private static State stateOf(Quantity ordered, Collection<Quantity> weighings, boolean closed, Fraction weighed) {
        if (weighings.isEmpty()) {
            return State.NOT_WEIGHED;
        }
        if (closed || weighed.compareTo(Fraction.whole(ordered.containerCount())) >= 0) {
            return State.WEIGHED;
        }
        return State.PARTLY_WEIGHED;
    }
}
