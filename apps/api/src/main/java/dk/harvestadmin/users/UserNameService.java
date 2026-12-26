package dk.harvestadmin.users;

import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.AppUserRepository;
import dk.harvestadmin.auth.AuthenticatedUser;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The names of the users who made a change, for histories such as a weighing's (US-VE-02 AC3).
 * Only names, never e-mail addresses or roles, and only users in the caller's own organisation
 * (ADR-0005). Gardeners and administrators read weighing histories, so they may look up names.
 */
@Service
public class UserNameService {

    private final AppUserRepository users;

    UserNameService(AppUserRepository users) {
        this.users = users;
    }

    /** The name of each user with one of the ids in the organisation. Other ids are left out. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public Map<UUID, String> namesOf(AuthenticatedUser user, Collection<UUID> userIds) {
        if (userIds.isEmpty()) {
            return Map.of();
        }
        return users.findByOrganisationIdAndIdIn(user.organisationId(), userIds).stream()
                .collect(Collectors.toMap(AppUser::getId, AppUser::getName));
    }
}
