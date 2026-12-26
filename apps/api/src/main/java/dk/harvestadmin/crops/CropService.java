package dk.harvestadmin.crops;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.containers.ContainerService;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Crops as master data (US-MD-01). Every role reads them, because the harvest plan, orders and
 * weighing use them. Only {@code ADMIN} creates, changes and archives them (US-AU-04). Every method
 * only sees the user's own organisation, also for the category, plant family and containers a
 * crop points at (ADR-0005).
 *
 * <p>Public, because prices check their crop through this service and never through the
 * repository (ADR-0009).
 */
@Service
public class CropService {

    private static final String NAME_TAKEN = "A crop with this name and variety already exists";

    private final CropRepository crops;
    private final CategoryRepository categories;
    private final PlantFamilyRepository plantFamilies;
    private final ContainerService containers;

    CropService(
            CropRepository crops,
            CategoryRepository categories,
            PlantFamilyRepository plantFamilies,
            ContainerService containers) {
        this.crops = crops;
        this.categories = categories;
        this.plantFamilies = plantFamilies;
        this.containers = containers;
    }

    /** The crops that can be chosen, or all of them including archived ones. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public List<Crop> list(AuthenticatedUser user, boolean includeArchived) {
        return crops.findAllInOrganisation(user.organisationId(), includeArchived);
    }

    /**
     * Every crop in the organisation, archived ones included, as records, so another feature can
     * name and group crops without the entity (ADR-0009), e.g. the harvest record (US-OV-05).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public List<CropResponse> listAll(AuthenticatedUser user) {
        return list(user, true).stream().map(CropResponse::from).toList();
    }

    /**
     * The organisation's categories as records, so another feature can group crops without the
     * entity (ADR-0009), e.g. the harvest record (US-OV-05).
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public List<CategoryResponse> listAllCategories(AuthenticatedUser user) {
        return categories.findAllInOrganisation(user.organisationId()).stream()
                .map(CategoryResponse::from)
                .toList();
    }

    /** Whether the crop exists in the user's organisation. Archived crops count. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public boolean isInOrganisation(AuthenticatedUser user, UUID id) {
        return crops.findInOrganisation(id, user.organisationId()).isPresent();
    }

    /**
     * Whether a crop in the user's organisation can be chosen, and in which containers. A crop in
     * another organisation is treated as missing.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public CropChoice choice(AuthenticatedUser user, UUID id) {
        return CropChoice.of(find(user, id));
    }

    /**
     * As {@link #choice}, for several crops at once, by crop id. If one of them is missing or in
     * another organisation, none are returned.
     */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public Map<UUID, CropChoice> choices(AuthenticatedUser user, Set<UUID> ids) {
        Map<UUID, CropChoice> choices = crops.findAllInOrganisationById(ids, user.organisationId()).stream()
                .map(CropChoice::of)
                .collect(Collectors.toMap(CropChoice::id, Function.identity()));
        if (!choices.keySet().containsAll(ids)) {
            throw new NotFoundException("Crop");
        }
        return choices;
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Crop create(AuthenticatedUser admin, CropDetails details) {
        Crop crop = new Crop(admin.organisationId(), details);
        rejectForeignReferences(admin, details);
        rejectTakenName(admin, crop.getName(), crop.getVariety(), null);
        return saveAndFlush(crop);
    }

    /**
     * The crop with the name and variety, regardless of letter case and also if archived, or a new
     * one in the category with the name, which is created if it does not exist (D7, D8 in
     * docs/design/data-model.md). The spreadsheet import (US-IM-01) uses it, so crops and categories
     * the farm already has are reused, and a second import creates no duplicates (AC5). The category
     * of an existing crop is not changed.
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public ImportedCrop findOrCreate(AuthenticatedUser admin, String categoryName, String name, String variety) {
        String validName = Crop.validName(name);
        String validVariety = Crop.validVariety(variety);
        Optional<Crop> existing = crops.findByNameAndVariety(
                admin.organisationId(), validName, validVariety == null ? "" : validVariety);
        if (existing.isPresent()) {
            return new ImportedCrop(existing.get().getId(), false, false);
        }
        String validCategory = Category.validName(categoryName);
        Optional<Category> category = categories.findByName(admin.organisationId(), validCategory);
        Category categoryToUse =
                category.orElseGet(() -> categories.saveAndFlush(new Category(admin.organisationId(), validCategory)));
        Crop crop = saveAndFlush(new Crop(
                admin.organisationId(),
                new CropDetails(validName, validVariety, categoryToUse.getId(), null, null, null, Set.of())));
        return new ImportedCrop(crop.getId(), true, category.isEmpty());
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Crop change(AuthenticatedUser admin, UUID id, CropDetails details) {
        Crop crop = find(admin, id);
        // Checked before the change: the lookups would otherwise flush the changed crop first.
        rejectForeignReferences(admin, details);
        rejectTakenName(admin, Crop.validName(details.name()), Crop.validVariety(details.variety()), id);
        crop.change(details);
        return saveAndFlush(crop);
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Crop archive(AuthenticatedUser admin, UUID id) {
        Crop crop = find(admin, id);
        crop.archive();
        return crop;
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Crop restore(AuthenticatedUser admin, UUID id) {
        Crop crop = find(admin, id);
        crop.restore();
        return crop;
    }

    private Crop find(AuthenticatedUser user, UUID id) {
        return crops.findInOrganisation(id, user.organisationId())
                .orElseThrow(() -> new NotFoundException("Crop"));
    }

    /**
     * A category, plant family or container from another organisation is treated as missing.
     * Missing required values are left to {@link Crop}, which rejects them.
     */
    private void rejectForeignReferences(AuthenticatedUser admin, CropDetails details) {
        UUID organisationId = admin.organisationId();
        if (details.categoryId() != null
                && categories
                        .findByIdAndOrganisationId(details.categoryId(), organisationId)
                        .isEmpty()) {
            throw new NotFoundException("Category");
        }
        if (details.plantFamilyId() != null
                && plantFamilies
                        .findByIdAndOrganisationId(details.plantFamilyId(), organisationId)
                        .isEmpty()) {
            throw new NotFoundException("Plant family");
        }
        Set<UUID> containerIds = details.containerIds() == null ? Set.of() : details.containerIds();
        if (!containerIds.isEmpty()
                && containerIds.stream().noneMatch(Objects::isNull)
                && !containers.allInOrganisation(admin, containerIds)) {
            throw new NotFoundException("Container");
        }
    }

    private void rejectTakenName(AuthenticatedUser admin, String name, String variety, UUID allowedId) {
        crops.findByNameAndVariety(admin.organisationId(), name, variety == null ? "" : variety)
                .filter(existing -> !existing.getId().equals(allowedId))
                .ifPresent(existing -> {
                    throw new ConflictException(NAME_TAKEN);
                });
    }

    private Crop saveAndFlush(Crop crop) {
        try {
            return crops.saveAndFlush(crop);
        } catch (DataIntegrityViolationException e) {
            // Two administrators saved the same name at the same moment: the unique index decides.
            throw new ConflictException(NAME_TAKEN);
        }
    }
}
