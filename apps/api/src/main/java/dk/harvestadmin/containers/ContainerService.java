package dk.harvestadmin.containers;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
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

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Container create(AuthenticatedUser admin, String name, ContainerIcon icon, int tareGrams) {
        Container container = new Container(admin.organisationId(), name, icon, tareGrams);
        rejectTakenName(admin, container.getName(), null);
        return saveAndFlush(container);
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Container change(AuthenticatedUser admin, UUID id, String name, ContainerIcon icon, int tareGrams) {
        Container container = containers
                .findByIdAndOrganisationId(id, admin.organisationId())
                .orElseThrow(() -> new NotFoundException("Container"));
        // Checked before the change: the lookup would otherwise flush the changed name first.
        rejectTakenName(admin, Container.validName(name), id);
        container.change(name, icon, tareGrams);
        return saveAndFlush(container);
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
