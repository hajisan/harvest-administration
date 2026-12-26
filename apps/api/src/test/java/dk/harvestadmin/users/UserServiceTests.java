package dk.harvestadmin.users;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.AppUserRepository;
import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.auth.TestUsers;
import dk.harvestadmin.auth.UserSessions;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.customers.CustomerService;
import dk.harvestadmin.organisation.OrganisationService;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * Business rules of user administration (US-AU-02, US-AU-03, US-MD-02 AC4, #91), without Spring or
 * a database.
 */
class UserServiceTests {

    private static final UUID ORGANISATION = UUID.randomUUID();

    private final AppUserRepository users = mock(AppUserRepository.class);
    private final PasswordEncoder passwordEncoder = mock(PasswordEncoder.class);
    private final UserSessions sessions = mock(UserSessions.class);
    private final CustomerService customers = mock(CustomerService.class);
    private final OrganisationService organisations = mock(OrganisationService.class);
    private final UserService administration =
            new UserService(users, passwordEncoder, sessions, customers, organisations);

    private AuthenticatedUser admin;

    @BeforeEach
    void setUp() {
        admin = TestUsers.authenticated(userWithId(UUID.randomUUID(), "Test Admin", "admin@example.com", Role.ADMIN));
        when(passwordEncoder.encode(any())).thenAnswer(call -> "{test}" + call.getArgument(0));
        when(users.saveAndFlush(any())).thenAnswer(call -> call.getArgument(0));
    }

    @Test
    void createGivesTheUserTheTemporaryPasswordAsHashAndAllRolesInTheAdminsOrganisation() {
        AppUser created = administration.create(
                admin, " New Gardener ", "New@Example.com", "temporary-pw", Set.of(Role.GARDENER, Role.ADMIN));

        assertThat(created.getOrganisationId()).isEqualTo(ORGANISATION);
        assertThat(created.getName()).isEqualTo("New Gardener");
        assertThat(created.getEmail()).isEqualTo("new@example.com");
        assertThat(created.getRoles()).containsExactlyInAnyOrder(Role.GARDENER, Role.ADMIN);
        assertThat(created.getPasswordHash()).isEqualTo("{test}temporary-pw");
        assertThat(created.isActive()).isTrue();
        assertThat(created.isMustChangePassword()).isTrue();
    }

    @Test
    void createRejectsEmailThatAlreadyExistsInAnyCase() {
        when(users.findByEmail("taken@example.com"))
                .thenReturn(Optional.of(userWithId(UUID.randomUUID(), "Existing", "taken@example.com", Role.KITCHEN)));

        assertThatThrownBy(() ->
                        administration.create(admin, "New", " Taken@Example.COM ", "temporary-pw", Set.of(Role.KITCHEN)))
                .isInstanceOf(EmailAlreadyInUseException.class)
                .hasMessage("A user with this e-mail already exists");
        verify(users, never()).saveAndFlush(any());
    }

    @Test
    void createRejectsEmailTakenAtTheSameMomentByAnotherAdmin() {
        when(users.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("app_user_email_key"));

        assertThatThrownBy(() ->
                        administration.create(admin, "New", "race@example.com", "temporary-pw", Set.of(Role.KITCHEN)))
                .isInstanceOf(EmailAlreadyInUseException.class);
    }

    @Test
    void changeRolesReplacesAllRoles() {
        AppUser user = existingUser(Role.KITCHEN);

        administration.changeRoles(admin, user.getId(), Set.of(Role.GARDENER, Role.ADMIN));

        assertThat(user.getRoles()).containsExactlyInAnyOrder(Role.GARDENER, Role.ADMIN);
    }

    @Test
    void roleChangeEndsTheUsersSessions() {
        AppUser user = existingUser(Role.KITCHEN);

        administration.changeRoles(admin, user.getId(), Set.of(Role.GARDENER));

        verify(sessions).endAllSessionsOf(user.getId());
    }

    @Test
    void savingTheSameRolesKeepsTheUsersSessions() {
        AppUser user = existingUser(Role.KITCHEN);

        administration.changeRoles(admin, user.getId(), Set.of(Role.KITCHEN));

        verify(sessions, never()).endAllSessionsOf(any());
    }

    @Test
    void adminCannotRemoveOwnAdminRole() {
        assertThatThrownBy(() -> administration.changeRoles(admin, admin.id(), Set.of(Role.GARDENER)))
                .isInstanceOf(OwnAdminAccessException.class)
                .hasMessage("You cannot remove your own admin role");
    }

    @Test
    void adminCanAddRolesToThemselvesAsLongAsAdminStays() {
        AppUser self = userWithId(admin.id(), "Test Admin", "admin@example.com", Role.ADMIN);
        when(users.findByIdAndOrganisationId(admin.id(), ORGANISATION)).thenReturn(Optional.of(self));

        administration.changeRoles(admin, admin.id(), Set.of(Role.GARDENER, Role.ADMIN));

        assertThat(self.getRoles()).containsExactlyInAnyOrder(Role.GARDENER, Role.ADMIN);
    }

    @Test
    void deactivatedUserIsKeptButInactive() {
        AppUser user = existingUser(Role.GARDENER);

        administration.changeActive(admin, user.getId(), false);

        assertThat(user.isActive()).isFalse();
        verify(users, never()).delete(any());
        verify(sessions).endAllSessionsOf(user.getId());
    }

    @Test
    void deactivatedUserCanBeReactivated() {
        AppUser user = existingUser(Role.GARDENER);
        administration.changeActive(admin, user.getId(), false);

        administration.changeActive(admin, user.getId(), true);

        assertThat(user.isActive()).isTrue();
    }

    @Test
    void adminCannotDeactivateThemselves() {
        assertThatThrownBy(() -> administration.changeActive(admin, admin.id(), false))
                .isInstanceOf(OwnAdminAccessException.class)
                .hasMessage("You cannot deactivate yourself");
    }

    @Test
    void userOutsideTheAdminsOrganisationIsNotFound() {
        UUID otherOrganisationsUser = UUID.randomUUID();
        when(users.findByIdAndOrganisationId(otherOrganisationsUser, ORGANISATION)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> administration.changeActive(admin, otherOrganisationsUser, false))
                .isInstanceOf(UserNotFoundException.class);
        assertThatThrownBy(() -> administration.changeRoles(admin, otherOrganisationsUser, Set.of(Role.KITCHEN)))
                .isInstanceOf(UserNotFoundException.class);
        assertThatThrownBy(() -> administration.resetPassword(admin, otherOrganisationsUser, "temporary-pw"))
                .isInstanceOf(UserNotFoundException.class);
    }

    /** US-AU-03 AC1 and AC3. */
    @Test
    void resetPasswordStoresHashOfNewTemporaryPasswordAndRequiresChange() {
        AppUser user = existingUser(Role.GARDENER);

        administration.resetPassword(admin, user.getId(), "new-temporary");

        assertThat(user.getPasswordHash()).isEqualTo("{test}new-temporary");
        assertThat(user.isMustChangePassword()).isTrue();
    }

    /** US-AU-03 AC1. */
    @Test
    void resetPasswordEndsTheUsersSessions() {
        AppUser user = existingUser(Role.GARDENER);

        administration.resetPassword(admin, user.getId(), "new-temporary");

        verify(sessions).endAllSessionsOf(user.getId());
    }

    @Test
    void adminCannotResetOwnPassword() {
        assertThatThrownBy(() -> administration.resetPassword(admin, admin.id(), "new-temporary"))
                .isInstanceOf(OwnAdminAccessException.class)
                .hasMessage("You cannot reset your own password");
        verify(sessions, never()).endAllSessionsOf(any());
    }

    @Test
    void userResponseNeverContainsThePasswordHash() {
        AppUser user = existingUser(Role.KITCHEN);

        assertThat(UserResponse.from(user).toString()).doesNotContain(user.getPasswordHash());
        assertThat(UserResponse.class.getRecordComponents())
                .extracting(component -> component.getName())
                .containsExactly("id", "name", "email", "roles", "active", "mustChangePassword", "customerId");
    }

    @Test
    void kitchenUserIsLinkedToChosenCustomer() {
        AppUser kitchen = existingUser(Role.KITCHEN);
        UUID restaurantA = UUID.randomUUID();

        AppUser linked = administration.linkToCustomer(admin, kitchen.getId(), restaurantA);

        assertThat(linked.getCustomerId()).isEqualTo(restaurantA);
        verify(customers).requireChoosable(admin, restaurantA);
    }

    @Test
    void onlyKitchenUsersCanBeLinkedToCustomer() {
        AppUser gardener = existingUser(Role.GARDENER, Role.ADMIN);

        assertThatThrownBy(() -> administration.linkToCustomer(admin, gardener.getId(), UUID.randomUUID()))
                .isInstanceOf(ConflictException.class)
                .hasMessage("Only a user with the KITCHEN role can be linked to a customer");
        assertThat(gardener.getCustomerId()).isNull();
    }

    @Test
    void customerThatCannotBeChosenIsNotLinked() {
        AppUser kitchen = existingUser(Role.KITCHEN);
        UUID otherFarmsCustomer = UUID.randomUUID();
        doThrow(new NotFoundException("Customer")).when(customers).requireChoosable(admin, otherFarmsCustomer);

        assertThatThrownBy(() -> administration.linkToCustomer(admin, kitchen.getId(), otherFarmsCustomer))
                .isInstanceOf(NotFoundException.class);
        assertThat(kitchen.getCustomerId()).isNull();
    }

    @Test
    void linkIsRemovedWithoutCustomer() {
        AppUser kitchen = existingUser(Role.KITCHEN);
        kitchen.linkToCustomer(UUID.randomUUID());

        assertThat(administration.linkToCustomer(admin, kitchen.getId(), null).getCustomerId()).isNull();
        verify(customers, never()).requireChoosable(any(), any());
    }

    @Test
    void removingKitchenRoleClearsCustomerLink() {
        AppUser kitchen = existingUser(Role.KITCHEN);
        kitchen.linkToCustomer(UUID.randomUUID());

        administration.changeRoles(admin, kitchen.getId(), Set.of(Role.GARDENER));

        assertThat(kitchen.getCustomerId()).isNull();
    }

    @Test
    void addingAnotherRoleKeepsCustomerLink() {
        AppUser kitchen = existingUser(Role.KITCHEN);
        UUID restaurantA = UUID.randomUUID();
        kitchen.linkToCustomer(restaurantA);

        administration.changeRoles(admin, kitchen.getId(), Set.of(Role.KITCHEN, Role.GARDENER));

        assertThat(kitchen.getCustomerId()).isEqualTo(restaurantA);
    }

    /** #91 AC1. */
    @Test
    void deactivatingTheLastActiveAdministratorIsRefused() {
        AppUser lastAdmin = existingUser(Role.ADMIN);

        assertThatThrownBy(() -> administration.changeActive(admin, lastAdmin.getId(), false))
                .isInstanceOf(LastActiveAdminException.class)
                .isInstanceOf(ConflictException.class)
                .hasMessage("The organisation must keep at least one active administrator");
        assertThat(lastAdmin.isActive()).isTrue();
        verify(sessions, never()).endAllSessionsOf(any());
    }

    /** #91 AC1. */
    @Test
    void removingAdminFromTheLastActiveAdministratorIsRefused() {
        AppUser lastAdmin = existingUser(Role.ADMIN, Role.GARDENER);

        assertThatThrownBy(() -> administration.changeRoles(admin, lastAdmin.getId(), Set.of(Role.GARDENER)))
                .isInstanceOf(LastActiveAdminException.class);
        assertThat(lastAdmin.getRoles()).containsExactlyInAnyOrder(Role.ADMIN, Role.GARDENER);
        verify(sessions, never()).endAllSessionsOf(any());
    }

    /** #91 AC1. */
    @Test
    void administratorCanBeDeactivatedWhenAnotherActiveAdministratorRemains() {
        AppUser otherAdmin = existingUser(Role.ADMIN);
        when(users.existsOtherAdminWhoCanAct(ORGANISATION, otherAdmin.getId())).thenReturn(true);

        administration.changeActive(admin, otherAdmin.getId(), false);

        assertThat(otherAdmin.isActive()).isFalse();
    }

    /** #91 AC1. */
    @Test
    void adminRoleCanBeRemovedWhenAnotherActiveAdministratorRemains() {
        AppUser otherAdmin = existingUser(Role.ADMIN);
        when(users.existsOtherAdminWhoCanAct(ORGANISATION, otherAdmin.getId())).thenReturn(true);

        administration.changeRoles(admin, otherAdmin.getId(), Set.of(Role.GARDENER));

        assertThat(otherAdmin.getRoles()).containsExactly(Role.GARDENER);
    }

    /** #91: an administrator with a temporary password cannot act yet, so losing them leaves the others. */
    @Test
    void administratorWithTemporaryPasswordCanBeDeactivatedWithoutAnotherAdministrator() {
        AppUser newAdmin = existingUser(Role.ADMIN);
        newAdmin.resetPassword("{test}temporary");

        administration.changeActive(admin, newAdmin.getId(), false);

        assertThat(newAdmin.isActive()).isFalse();
    }

    /** #91 AC3: the check reads the state after the lock, so a change committed meanwhile is seen. */
    @Test
    void locksTheOrganisationBeforeCheckingForAnotherAdministrator() {
        AppUser otherAdmin = existingUser(Role.ADMIN);
        when(users.existsOtherAdminWhoCanAct(ORGANISATION, otherAdmin.getId())).thenReturn(true);

        administration.changeActive(admin, otherAdmin.getId(), false);

        InOrder order = inOrder(organisations, users);
        order.verify(organisations).lockForUserChanges(admin);
        order.verify(users).findByIdAndOrganisationId(otherAdmin.getId(), ORGANISATION);
        order.verify(users).existsOtherAdminWhoCanAct(ORGANISATION, otherAdmin.getId());
    }

    /** #91: removing the admin role takes the same lock as deactivation. */
    @Test
    void removingAdminRoleLocksTheOrganisation() {
        AppUser otherAdmin = existingUser(Role.ADMIN);
        when(users.existsOtherAdminWhoCanAct(ORGANISATION, otherAdmin.getId())).thenReturn(true);

        administration.changeRoles(admin, otherAdmin.getId(), Set.of(Role.GARDENER));

        verify(organisations).lockForUserChanges(admin);
    }

    /** #91: reactivating or keeping the admin role cannot leave the organisation without one. */
    @Test
    void changesThatKeepAdministratorsDoNotLock() {
        AppUser otherAdmin = existingUser(Role.ADMIN);

        administration.changeRoles(admin, otherAdmin.getId(), Set.of(Role.ADMIN, Role.GARDENER));
        administration.changeActive(admin, otherAdmin.getId(), true);

        verify(organisations, never()).lockForUserChanges(any());
    }

    private AppUser existingUser(Role... roles) {
        AppUser user = userWithId(UUID.randomUUID(), "Existing User", "existing@example.com", roles);
        when(users.findByIdAndOrganisationId(user.getId(), ORGANISATION)).thenReturn(Optional.of(user));
        return user;
    }

    private static AppUser userWithId(UUID id, String name, String email, Role... roles) {
        AppUser user = new AppUser(ORGANISATION, name, email, "{test}secret-hash", Set.of(roles));
        ReflectionTestUtils.setField(user, "id", id);
        return user;
    }
}
