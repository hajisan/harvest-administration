package dk.harvestadmin;

import static com.tngtech.archunit.base.DescribedPredicate.not;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.assignableTo;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAnyPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.methods;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noFields;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

import com.tngtech.archunit.core.domain.Dependency;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaMethod;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import jakarta.persistence.Entity;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.data.repository.Repository;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.RestController;

/**
 * The rules of ADR-0009 (package by feature), checked on the compiled application classes. A
 * failure names the class and the rule it breaks.
 */
class ArchitectureTests {

    private static final String ROOT = "dk.harvestadmin";
    private static final String COMMON = ROOT + ".common..";

    /**
     * Left out of the {@code @PreAuthorize} rule: login, password change, bootstrap and recovery run
     * for users without a role yet, or with no user at all, and are guarded by the filter chain.
     */
    private static final String AUTH = ROOT + ".auth..";

    /** The one exception in ADR-0009: user administration works on the user entity in auth. */
    private static final Set<String> USERS_MAY_USE_FROM_AUTH =
            Set.of(ROOT + ".auth.AppUser", ROOT + ".auth.AppUserRepository");

    private static final JavaClasses APPLICATION = new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages(ROOT);

    @Test
    void controllersDoNotUseRepositories() {
        noClasses()
                .that()
                .areAnnotatedWith(RestController.class)
                .should()
                .dependOnClassesThat(assignableTo(Repository.class))
                .because("a controller calls its service, which checks access and organisation (ADR-0009)")
                .check(APPLICATION);
    }

    @Test
    void controllersDoNotReturnEntities() {
        methods()
                .that()
                .areDeclaredInClassesThat()
                .areAnnotatedWith(RestController.class)
                .should(notReturnAnEntity())
                .because("entities never leave the API, only response records (ADR-0009)")
                .check(APPLICATION);
    }

    @Test
    void featuresDoNotUseOtherFeaturesEntitiesOrRepositories() {
        classes()
                .that()
                .resideInAPackage(ROOT + ".(*)..")
                .should(notUseAnotherFeaturesEntityOrRepository())
                .because("a feature reaches another feature's data through its service (ADR-0009)")
                .check(APPLICATION);
    }

    @Test
    void commonDoesNotUseFeatures() {
        noClasses()
                .that()
                .resideInAPackage(COMMON)
                .should()
                .dependOnClassesThat(resideInAPackage(ROOT + "..").and(not(resideInAPackage(COMMON))))
                .because("common is shared by every feature and depends on none of them (ADR-0009)")
                .check(APPLICATION);
    }

    @Test
    void packagesHaveNoCycles() {
        slices().matching(ROOT + ".(*)..").should().beFreeOfCycles().check(APPLICATION);
    }

    @Test
    void publicServiceMethodsCheckAccess() {
        methods()
                .that()
                .arePublic()
                .and()
                .areDeclaredInClassesThat()
                .areAnnotatedWith(Service.class)
                .and()
                .areDeclaredInClassesThat(resideInAPackage(ROOT + "..").and(not(resideInAnyPackage(AUTH, COMMON))))
                .should(beGuardedByPreAuthorize())
                .because("access control lives in the service (ADR-0009)")
                .check(APPLICATION);
    }

    @Test
    void requestsDoNotCarryTheOrganisation() {
        noFields()
                .that()
                .haveName("organisationId")
                .should()
                .beDeclaredInClassesThat()
                .haveSimpleNameEndingWith("Request")
                .because("the organisation always comes from the session, never from the request (ADR-0005, ADR-0009)")
                .check(APPLICATION);
    }

    private static ArchCondition<JavaMethod> notReturnAnEntity() {
        return new ArchCondition<>("not return an entity") {
            @Override
            public void check(JavaMethod method, ConditionEvents events) {
                method.getReturnType().getAllInvolvedRawTypes().stream()
                        .filter(type -> type.isAnnotatedWith(Entity.class))
                        .forEach(entity -> events.add(SimpleConditionEvent.violated(
                                method, method.getFullName() + " returns the entity " + entity.getName())));
            }
        };
    }

    private static ArchCondition<JavaClass> notUseAnotherFeaturesEntityOrRepository() {
        return new ArchCondition<>("not use another feature's entities or repositories") {
            @Override
            public void check(JavaClass origin, ConditionEvents events) {
                for (Dependency dependency : origin.getDirectDependenciesFromSelf()) {
                    JavaClass target = dependency.getTargetClass();
                    if (isEntityOrRepository(target) && crossesFeatures(origin, target) && !isAllowed(origin, target)) {
                        events.add(SimpleConditionEvent.violated(dependency, dependency.getDescription()));
                    }
                }
            }
        };
    }

    private static boolean isEntityOrRepository(JavaClass type) {
        return type.isAnnotatedWith(Entity.class) || type.isAssignableTo(Repository.class);
    }

    private static boolean crossesFeatures(JavaClass origin, JavaClass target) {
        Optional<String> targetFeature = featureOf(target);
        return targetFeature.isPresent() && !targetFeature.equals(featureOf(origin));
    }

    private static boolean isAllowed(JavaClass origin, JavaClass target) {
        return featureOf(origin).equals(Optional.of("users")) && USERS_MAY_USE_FROM_AUTH.contains(target.getName());
    }

    /** The first package below the root, e.g. {@code crops} for {@code dk.harvestadmin.crops.Crop}. */
    private static Optional<String> featureOf(JavaClass type) {
        String packageName = type.getPackageName();
        if (!packageName.startsWith(ROOT + ".")) {
            return Optional.empty();
        }
        return Optional.of(packageName.substring(ROOT.length() + 1).split("\\.")[0]);
    }

    private static ArchCondition<JavaMethod> beGuardedByPreAuthorize() {
        return new ArchCondition<>("be annotated with @PreAuthorize, on the method or its class") {
            @Override
            public void check(JavaMethod method, ConditionEvents events) {
                boolean guarded = method.isAnnotatedWith(PreAuthorize.class)
                        || method.getOwner().isAnnotatedWith(PreAuthorize.class);
                if (!guarded) {
                    events.add(SimpleConditionEvent.violated(
                            method, method.getFullName() + " has no @PreAuthorize"));
                }
            }
        };
    }
}
