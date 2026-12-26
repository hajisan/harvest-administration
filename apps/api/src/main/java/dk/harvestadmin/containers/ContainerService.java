package dk.harvestadmin.containers;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.InvalidValueException;
import dk.harvestadmin.common.NotFoundException;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Containers as master data (US-MD-03). Every role reads them, because the harvest plan, orders
 * and weighing use them. Only {@code ADMIN} creates and changes them (US-AU-04). Every method only
 * sees the user's own organisation (ADR-0005).
 *
 * <p>Public, because other features check containers through this service and never through the
 * repository (ADR-0009).
 */
@Service
public class ContainerService {

    private static final String NAME_TAKEN = "A container with this name already exists";
    static final String TARGET_COUNTS_AS_ANOTHER = "The container it counts as must not count as another container";
    static final String COUNTED_AS_BY_OTHERS =
            "Other containers count as this one, so it cannot count as another container";

    private final ContainerRepository containers;

    ContainerService(ContainerRepository containers) {
        this.containers = containers;
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public List<Container> list(AuthenticatedUser user) {
        return containers.findAllInOrganisation(user.organisationId());
    }

    /**
     * Whether every given container belongs to the user's organisation. A container from another
     * organisation, or one that does not exist, gives {@code false}.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public boolean allInOrganisation(AuthenticatedUser user, Set<UUID> ids) {
        return containers.countInOrganisation(user.organisationId(), ids) == ids.size();
    }

    /**
     * The container's tare in grams now. A weighing copies it, so changing the tare later does not
     * change the weighing (US-VE-01 AC10). A container from another organisation is not found.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public int tareGrams(AuthenticatedUser user, UUID id) {
        return containers
                .findByIdAndOrganisationId(id, user.organisationId())
                .orElseThrow(() -> new NotFoundException("Container"))
                .getTareGrams();
    }

    /**
     * Converts numbers of one container to another in the user's organisation (D9), e.g. to work
     * out what is left to order on the harvest plan (US-BE-01).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public ContainerConversion conversion(AuthenticatedUser user) {
        return ContainerConversion.of(containers.findAllInOrganisation(user.organisationId()));
    }

    /** Creates a container, optionally counting as a fraction of another ({@code countsAs} may be null). */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Container create(
            AuthenticatedUser admin, String name, ContainerIcon icon, int tareGrams, CountsAs countsAs) {
        Container container = new Container(admin.organisationId(), name, icon, tareGrams);
        rejectTakenName(admin, container.getName(), null);
        rejectInvalidCountsAs(admin, null, countsAs);
        container.countAs(countsAs);
        return saveAndFlush(container);
    }

    /**
     * Replaces name, icon, tare and the container it counts as. {@code null} for {@code countsAs}
     * means it counts as no other container (AC14).
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Container change(
            AuthenticatedUser admin, UUID id, String name, ContainerIcon icon, int tareGrams, CountsAs countsAs) {
        Container container = containers
                .findByIdAndOrganisationId(id, admin.organisationId())
                .orElseThrow(() -> new NotFoundException("Container"));
        // Checked before the change: the lookup would otherwise flush the changed name first.
        rejectTakenName(admin, Container.validName(name), id);
        rejectInvalidCountsAs(admin, id, countsAs);
        container.change(name, icon, tareGrams);
        container.countAs(countsAs);
        return saveAndFlush(container);
    }

    /**
     * Keeps the fractions to one level (D9): the container counted as is in the organisation and
     * counts as no other, and a container that others count as cannot itself count as another.
     */
    private void rejectInvalidCountsAs(AuthenticatedUser admin, UUID id, CountsAs countsAs) {
        if (countsAs == null || countsAs.containerId().equals(id)) {
            // Counting as itself is the entity's rule, with its own message.
            return;
        }
        Container target = containers
                .findByIdAndOrganisationId(countsAs.containerId(), admin.organisationId())
                .orElseThrow(() -> new NotFoundException("Container"));
        if (target.getCountsAs().isPresent()) {
            throw new InvalidValueException(TARGET_COUNTS_AS_ANOTHER);
        }
        if (id != null && containers.isCountedAsByAnother(admin.organisationId(), id)) {
            throw new InvalidValueException(COUNTED_AS_BY_OTHERS);
        }
    }

    private void rejectTakenName(AuthenticatedUser admin, String name, UUID allowedId) {
        containers
                .findByName(admin.organisationId(), name)
                .filter(existing -> !existing.getId().equals(allowedId))
                .ifPresent(existing -> {
                    throw new ConflictException(NAME_TAKEN);
                });
    }

    private Container saveAndFlush(Container container) {
        try {
            return containers.saveAndFlush(container);
        } catch (DataIntegrityViolationException e) {
            // Two administrators saved the same name at the same moment: the unique index decides.
            throw new ConflictException(NAME_TAKEN);
        }
    }
}
