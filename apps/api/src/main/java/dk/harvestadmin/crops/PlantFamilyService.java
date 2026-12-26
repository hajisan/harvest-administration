package dk.harvestadmin.crops;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.NotFoundException;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Plant families as master data (US-MD-01). Every role reads them, only {@code ADMIN} creates and
 * renames them (US-AU-04). Every method only sees the user's own organisation (ADR-0005).
 */
@Service
class PlantFamilyService {

    private static final String NAME_TAKEN = "A plant family with this name already exists";

    private final PlantFamilyRepository plantFamilies;

    PlantFamilyService(PlantFamilyRepository plantFamilies) {
        this.plantFamilies = plantFamilies;
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public List<PlantFamily> list(AuthenticatedUser user) {
        return plantFamilies.findAllInOrganisation(user.organisationId());
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public PlantFamily create(AuthenticatedUser admin, String name) {
        PlantFamily plantFamily = new PlantFamily(admin.organisationId(), name);
        rejectTakenName(admin, plantFamily.getName(), null);
        return saveAndFlush(plantFamily);
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public PlantFamily rename(AuthenticatedUser admin, UUID id, String name) {
        PlantFamily plantFamily = plantFamilies
                .findByIdAndOrganisationId(id, admin.organisationId())
                .orElseThrow(() -> new NotFoundException("Plant family"));
        // Checked before the change: the lookup would otherwise flush the changed name first.
        rejectTakenName(admin, PlantFamily.validName(name), id);
        plantFamily.rename(name);
        return saveAndFlush(plantFamily);
    }

    private void rejectTakenName(AuthenticatedUser admin, String name, UUID allowedId) {
        plantFamilies
                .findByName(admin.organisationId(), name)
                .filter(existing -> !existing.getId().equals(allowedId))
                .ifPresent(existing -> {
                    throw new ConflictException(NAME_TAKEN);
                });
    }

    private PlantFamily saveAndFlush(PlantFamily plantFamily) {
        try {
            return plantFamilies.saveAndFlush(plantFamily);
        } catch (DataIntegrityViolationException e) {
            // Two administrators saved the same name at the same moment: the unique index decides.
            throw new ConflictException(NAME_TAKEN);
        }
    }
}
