package dk.harvestadmin.containers;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Converts a number of one container to another with the fractions the containers count as (D9 in
 * docs/design/data-model.md). What is left to order on the harvest plan is the plan's quantity minus
 * the week's order lines converted to the plan's container (US-BE-01 AC12). A line in a container
 * that cannot be converted is not subtracted.
 *
 * <p>The numbers are exact fractions, so 3 × ⅓ crate is exactly 1 crate.
 */
public final class ContainerConversion {

    private final Map<UUID, CountsAs> countsAs;

    private ContainerConversion(Map<UUID, CountsAs> countsAs) {
        this.countsAs = Map.copyOf(countsAs);
    }

    /** The conversion between the given containers, which belong to one organisation. */
    static ContainerConversion of(Collection<Container> containers) {
        Map<UUID, CountsAs> countsAs = new HashMap<>();
        containers.forEach(container ->
                container.getCountsAs().ifPresent(fraction -> countsAs.put(container.getId(), fraction)));
        return new ContainerConversion(countsAs);
    }

    /**
     * The conversion where each key container counts as its value. Other features build one in
     * their unit tests; the application gets it from {@link ContainerService#conversion}.
     */
    public static ContainerConversion ofCountsAs(Map<UUID, CountsAs> countsAs) {
        return new ContainerConversion(countsAs);
    }

    /**
     * How many {@code to} containers one {@code from} container counts as, or empty when the two
     * cannot be converted. Same container: 1. {@code from} counts as {@code to}: its fraction.
     * {@code to} counts as {@code from}: 1 / that fraction. Both count as the same third container:
     * the ratio of their fractions.
     */
    public Optional<Fraction> factor(UUID from, UUID to) {
        if (from.equals(to)) {
            return Optional.of(Fraction.ONE);
        }
        CountsAs fromCountsAs = countsAs.get(from);
        CountsAs toCountsAs = countsAs.get(to);
        if (fromCountsAs != null && fromCountsAs.containerId().equals(to)) {
            return Optional.of(fromCountsAs.fraction());
        }
        if (toCountsAs != null && toCountsAs.containerId().equals(from)) {
            return Optional.of(Fraction.ONE.dividedBy(toCountsAs.fraction()));
        }
        if (fromCountsAs != null
                && toCountsAs != null
                && fromCountsAs.containerId().equals(toCountsAs.containerId())) {
            return Optional.of(fromCountsAs.fraction().dividedBy(toCountsAs.fraction()));
        }
        return Optional.empty();
    }

    /** {@code count} of {@code from} as a number of {@code to}, or empty when they cannot be converted. */
    public Optional<Fraction> convert(int count, UUID from, UUID to) {
        return factor(from, to).map(factor -> factor.times(count));
    }
}
