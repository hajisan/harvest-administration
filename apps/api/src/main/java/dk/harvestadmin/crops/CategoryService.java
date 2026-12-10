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
 * Categories as master data (US-MD-01). Every role reads them, only {@code ADMIN} creates and
 * renames them (US-AU-04). Every method only sees the user's own organisation (ADR-0005).
 */
@Service
class CategoryService {

    private static final String NAME_TAKEN = "A category with this name already exists";

    private final CategoryRepository categories;

    CategoryService(CategoryRepository categories) {
        this.categories = categories;
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public List<Category> list(AuthenticatedUser user) {
        return categories.findAllInOrganisation(user.organisationId());
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Category create(AuthenticatedUser admin, String name) {
        Category category = new Category(admin.organisationId(), name);
        rejectTakenName(admin, category.getName(), null);
        return saveAndFlush(category);
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Category rename(AuthenticatedUser admin, UUID id, String name) {
        Category category = categories
                .findByIdAndOrganisationId(id, admin.organisationId())
                .orElseThrow(() -> new NotFoundException("Category"));
        // Checked before the change: the lookup would otherwise flush the changed name first.
        rejectTakenName(admin, Category.validName(name), id);
        category.rename(name);
        return saveAndFlush(category);
    }

    private void rejectTakenName(AuthenticatedUser admin, String name, UUID allowedId) {
        categories
                .findByName(admin.organisationId(), name)
                .filter(existing -> !existing.getId().equals(allowedId))
                .ifPresent(existing -> {
                    throw new ConflictException(NAME_TAKEN);
                });
    }

    private Category saveAndFlush(Category category) {
        try {
            return categories.saveAndFlush(category);
        } catch (DataIntegrityViolationException e) {
            // Two administrators saved the same name at the same moment: the unique index decides.
            throw new ConflictException(NAME_TAKEN);
        }
    }
}
