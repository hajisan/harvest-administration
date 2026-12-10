package dk.harvestadmin.seasons;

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
 * The farm's seasons as master data (US-MD-04). Every role reads them, because prices and harvest
 * plans will use them. Only {@code ADMIN} creates, changes and deletes them (US-AU-04). Every
 * method only sees the user's own organisation (ADR-0005).
 *
 * <p>Public, because other features will reach seasons through this service and never through the
 * repository (ADR-0009).
 */
@Service
public class SeasonService {

    private static final String NAME_TAKEN = "A season with this name already exists";

    private final SeasonRepository seasons;

    SeasonService(SeasonRepository seasons) {
        this.seasons = seasons;
    }

    /** All the organisation's seasons in the order they start in the year. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public List<Season> list(AuthenticatedUser user) {
        return seasons.findAllInOrganisation(user.organisationId());
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Season create(AuthenticatedUser admin, String name, int fromWeek, int toWeek) {
        Season season = new Season(admin.organisationId(), name, fromWeek, toWeek);
        rejectTakenName(admin, season.getName(), null);
        return saveAndFlush(season);
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Season change(AuthenticatedUser admin, UUID id, String name, int fromWeek, int toWeek) {
        Season season = find(admin, id);
        // Checked before the change: the lookup would otherwise flush the changed name first.
        rejectTakenName(admin, Season.validName(name), id);
        season.change(name, fromWeek, toWeek);
        return saveAndFlush(season);
    }

    /**
     * Deletes the season. Nothing points at a season yet. A later story that links data to seasons
     * must reject deleting a season in use with a conflict (docs/design/data-model.md).
     */
    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public void delete(AuthenticatedUser admin, UUID id) {
        seasons.delete(find(admin, id));
    }

    private Season find(AuthenticatedUser user, UUID id) {
        return seasons.findByIdAndOrganisationId(id, user.organisationId())
                .orElseThrow(() -> new NotFoundException("Season"));
    }

    private void rejectTakenName(AuthenticatedUser admin, String name, UUID allowedId) {
        seasons.findByName(admin.organisationId(), name)
                .filter(existing -> !existing.getId().equals(allowedId))
                .ifPresent(existing -> {
                    throw new ConflictException(NAME_TAKEN);
                });
    }

    private Season saveAndFlush(Season season) {
        try {
            return seasons.saveAndFlush(season);
        } catch (DataIntegrityViolationException e) {
            // Two administrators saved the same name at the same moment: the unique index decides.
            throw new ConflictException(NAME_TAKEN);
        }
    }
}
