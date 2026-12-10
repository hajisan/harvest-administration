package dk.harvestadmin.organisation;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.common.NotFoundException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The user's own farm and its settings (US-MD-05). Every role reads it, because the farm's name is
 * shown to everyone. Only {@code ADMIN} changes it (US-AU-04). The organisation always comes from
 * the logged-in user, so there is no way to ask for another one.
 */
@Service
public class OrganisationService {

    private final OrganisationRepository organisations;

    OrganisationService(OrganisationRepository organisations) {
        this.organisations = organisations;
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'KITCHEN', 'ADMIN')")
    public OrganisationResponse own(AuthenticatedUser user) {
        return OrganisationResponse.from(find(user));
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public OrganisationResponse changeOrganicCertNumber(AuthenticatedUser admin, String number) {
        Organisation organisation = find(admin);
        organisation.changeOrganicCertNumber(number);
        return OrganisationResponse.from(organisation);
    }

    private Organisation find(AuthenticatedUser user) {
        // Every user belongs to an organisation by a foreign key, so this only fails if the
        // organisation was removed while the user was logged in.
        return organisations.findById(user.organisationId()).orElseThrow(() -> new NotFoundException("Organisation"));
    }
}
