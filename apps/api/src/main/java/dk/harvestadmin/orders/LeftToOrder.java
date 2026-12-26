package dk.harvestadmin.orders;

import dk.harvestadmin.containers.ContainerConversion;
import dk.harvestadmin.containers.Fraction;
import java.util.Collection;
import java.util.Optional;

/**
 * How much of a crop is left to order in the week, for both kitchens together (US-BE-01 AC10 and
 * AC12, D9 in docs/design/data-model.md): the plan's quantity minus the week's order lines,
 * converted to the plan's container. A line in a container that cannot be converted is not
 * subtracted. Below zero, the kitchens have ordered more than the plan (AC3).
 */
final class LeftToOrder {

    private LeftToOrder() {}

    /**
     * In the plan's container, or empty when the plan has no quantity for the crop, so there is
     * nothing to count down from.
     */
    static Optional<Fraction> of(Quantity planned, Collection<Quantity> ordered, ContainerConversion conversion) {
        if (planned == null) {
            return Optional.empty();
        }
        Fraction left = Fraction.whole(planned.containerCount());
        for (Quantity line : ordered) {
            Optional<Fraction> converted =
                    conversion.convert(line.containerCount(), line.containerId(), planned.containerId());
            if (converted.isPresent()) {
                left = left.minus(converted.get());
            }
        }
        return Optional.of(left);
    }
}
