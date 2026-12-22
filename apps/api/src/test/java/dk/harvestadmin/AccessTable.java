package dk.harvestadmin;

import static java.util.stream.Collectors.toCollection;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Stream;
import org.springframework.context.ApplicationContext;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.RequestMappingInfoHandlerMapping;

/**
 * Who may call each endpoint of the API (US-AU-04). This table is the documentation of what each
 * role may do, and {@link EndpointAccessIntegrationTests} checks it against the running application.
 *
 * <p>A new endpoint needs a line here. "No role" is a user who logged in with a temporary password
 * and has no roles until they have chosen their own (US-AU-03). A user with several roles may do what
 * any one of them may.
 *
 * <p>"yes" means that the role gets past the access check. What it may do with the single record can
 * be narrower, e.g. a gardener only corrects weighings from today and yesterday, and a kitchen only
 * orders for its own customer. The tests of each feature cover that.
 */
final class AccessTable {

    private static final String TABLE = """
            Method | Path                                            | No login | No role | GARDENER | KITCHEN | ADMIN

            # Open without a login
            POST   | /api/v1/auth/login                              | yes      | yes     | yes      | yes     | yes
            POST   | /api/v1/auth/logout                             | yes      | yes     | yes      | yes     | yes
            GET    | /actuator/health                                | yes      | yes     | yes      | yes     | yes
            GET    | /actuator/health/**                             | yes      | yes     | yes      | yes     | yes
            GET    | /v3/api-docs                                    | yes      | yes     | yes      | yes     | yes

            # The user themselves, also with a temporary password
            GET    | /api/v1/auth/me                                 | -        | yes     | yes      | yes     | yes
            PUT    | /api/v1/auth/password                           | -        | yes     | yes      | yes     | yes

            # Master data: every role reads it, only ADMIN changes it
            GET    | /api/v1/organisation                            | -        | -       | yes      | yes     | yes
            PUT    | /api/v1/organisation/organic-cert-number        | -        | -       | -        | -       | yes
            GET    | /api/v1/crops                                   | -        | -       | yes      | yes     | yes
            POST   | /api/v1/crops                                   | -        | -       | -        | -       | yes
            PUT    | /api/v1/crops/{id}                              | -        | -       | -        | -       | yes
            POST   | /api/v1/crops/{id}/archive                      | -        | -       | -        | -       | yes
            POST   | /api/v1/crops/{id}/restore                      | -        | -       | -        | -       | yes
            GET    | /api/v1/categories                              | -        | -       | yes      | yes     | yes
            POST   | /api/v1/categories                              | -        | -       | -        | -       | yes
            PUT    | /api/v1/categories/{id}                         | -        | -       | -        | -       | yes
            GET    | /api/v1/plant-families                          | -        | -       | yes      | yes     | yes
            POST   | /api/v1/plant-families                          | -        | -       | -        | -       | yes
            PUT    | /api/v1/plant-families/{id}                     | -        | -       | -        | -       | yes
            GET    | /api/v1/containers                              | -        | -       | yes      | yes     | yes
            POST   | /api/v1/containers                              | -        | -       | -        | -       | yes
            PUT    | /api/v1/containers/{id}                         | -        | -       | -        | -       | yes
            GET    | /api/v1/customers                               | -        | -       | yes      | yes     | yes
            POST   | /api/v1/customers                               | -        | -       | -        | -       | yes
            PUT    | /api/v1/customers/{id}                          | -        | -       | -        | -       | yes
            POST   | /api/v1/customers/{id}/archive                  | -        | -       | -        | -       | yes
            POST   | /api/v1/customers/{id}/restore                  | -        | -       | -        | -       | yes
            GET    | /api/v1/seasons                                 | -        | -       | yes      | yes     | yes
            POST   | /api/v1/seasons                                 | -        | -       | -        | -       | yes
            PUT    | /api/v1/seasons/{id}                            | -        | -       | -        | -       | yes
            DELETE | /api/v1/seasons/{id}                            | -        | -       | -        | -       | yes

            # Prices: a kitchen sees only its own, on the order page
            GET    | /api/v1/crop-prices                             | -        | -       | yes      | -       | yes
            GET    | /api/v1/crop-prices/{id}                        | -        | -       | yes      | -       | yes
            POST   | /api/v1/crop-prices                             | -        | -       | -        | -       | yes
            POST   | /api/v1/crop-prices/new-period                  | -        | -       | -        | -       | yes
            PUT    | /api/v1/crop-prices/{id}                        | -        | -       | -        | -       | yes
            DELETE | /api/v1/crop-prices/{id}                        | -        | -       | -        | -       | yes
            GET    | /api/v1/customer-prices                         | -        | -       | yes      | -       | yes
            GET    | /api/v1/customer-prices/{id}                    | -        | -       | yes      | -       | yes
            POST   | /api/v1/customer-prices                         | -        | -       | -        | -       | yes
            PUT    | /api/v1/customer-prices/{id}                    | -        | -       | -        | -       | yes
            DELETE | /api/v1/customer-prices/{id}                    | -        | -       | -        | -       | yes

            # Harvest plan: a kitchen sees what it can order, on the order page
            GET    | /api/v1/harvest-plans                           | -        | -       | yes      | -       | yes
            GET    | /api/v1/harvest-plans/{id}                      | -        | -       | yes      | -       | yes
            GET    | /api/v1/harvest-plans/weeks/{isoYear}/{isoWeek} | -        | -       | yes      | -       | yes
            GET    | /api/v1/harvest-plans/{planId}/ordered-crops    | -        | -       | yes      | -       | -
            POST   | /api/v1/harvest-plans                           | -        | -       | yes      | -       | -
            POST   | /api/v1/harvest-plans/{planId}/items            | -        | -       | yes      | -       | -
            POST   | /api/v1/harvest-plans/{planId}/items/batch      | -        | -       | yes      | -       | -
            PATCH  | /api/v1/harvest-plans/{planId}/items/batch      | -        | -       | yes      | -       | -
            PUT    | /api/v1/harvest-plans/{planId}/items/{itemId}   | -        | -       | yes      | -       | -
            DELETE | /api/v1/harvest-plans/{planId}/items/{itemId}   | -        | -       | yes      | -       | -

            # Orders: only the kitchens, each for its own customer
            GET    | /api/v1/orders/weeks/{isoYear}/{isoWeek}        | -        | -       | -        | yes     | -
            PUT    | /api/v1/orders/items/{itemId}/days/{day}        | -        | -       | -        | yes     | -

            # Today's harvest
            GET    | /api/v1/todays-harvest                          | -        | -       | yes      | -       | -
            GET    | /api/v1/todays-harvest/to-weigh                 | -        | -       | yes      | -       | -
            PUT    | /api/v1/todays-harvest/lines/{lineId}/harvested | -        | -       | yes      | -       | -
            PUT    | /api/v1/todays-harvest/lines/{lineId}/closed    | -        | -       | yes      | -       | -
            POST   | /api/v1/todays-harvest/lines/{lineId}/weighings | -        | -       | yes      | -       | -

            # Weighings: GARDENER corrects today's and yesterday's, ADMIN any day
            GET    | /api/v1/weighings                               | -        | -       | yes      | -       | -
            POST   | /api/v1/weighings                               | -        | -       | yes      | -       | -
            PUT    | /api/v1/weighings/{id}                          | -        | -       | yes      | -       | yes
            DELETE | /api/v1/weighings/{id}                          | -        | -       | yes      | -       | yes
            POST   | /api/v1/weighings/{id}/restore                  | -        | -       | yes      | -       | yes
            GET    | /api/v1/weighings/{id}/history                  | -        | -       | yes      | -       | yes
            GET    | /api/v1/weighings/missing-price                 | -        | -       | -        | -       | yes
            PUT    | /api/v1/weighings/{id}/free                     | -        | -       | -        | -       | yes
            POST   | /api/v1/weighings/{id}/valid-price              | -        | -       | -        | -       | yes

            # Lines without a weighing and delivery fees
            GET    | /api/v1/unweighed-lines                         | -        | -       | yes      | -       | yes
            POST   | /api/v1/unweighed-lines                         | -        | -       | yes      | -       | yes
            PUT    | /api/v1/unweighed-lines/{id}                    | -        | -       | yes      | -       | yes
            DELETE | /api/v1/unweighed-lines/{id}                    | -        | -       | yes      | -       | yes
            GET    | /api/v1/delivery-fees                           | -        | -       | yes      | -       | yes
            PUT    | /api/v1/delivery-fees/{customerId}/{day}        | -        | -       | yes      | -       | yes
            DELETE | /api/v1/delivery-fees/{customerId}/{day}        | -        | -       | yes      | -       | yes
            GET    | /api/v1/delivery-fee-rates                      | -        | -       | -        | -       | yes
            PUT    | /api/v1/delivery-fee-rates/{validFrom}          | -        | -       | -        | -       | yes

            # Totals, statements and the harvest record
            GET    | /api/v1/overview/totals                         | -        | -       | -        | -       | yes
            GET    | /api/v1/overview/crops                          | -        | -       | -        | -       | yes
            GET    | /api/v1/overview/harvest-record                 | -        | -       | -        | -       | yes
            GET    | /api/v1/monthly-statements                      | -        | -       | -        | -       | yes

            # Users
            GET    | /api/v1/users                                   | -        | -       | -        | -       | yes
            POST   | /api/v1/users                                   | -        | -       | -        | -       | yes
            PUT    | /api/v1/users/{id}/roles                        | -        | -       | -        | -       | yes
            PUT    | /api/v1/users/{id}/active                       | -        | -       | -        | -       | yes
            PUT    | /api/v1/users/{id}/customer                     | -        | -       | -        | -       | yes
            PUT    | /api/v1/users/{id}/password                     | -        | -       | -        | -       | yes

            # From Spring: the list of technical endpoints, and the OpenAPI document as YAML
            GET    | /actuator                                       | -        | -       | yes      | yes     | yes
            GET    | /v3/api-docs.yaml                               | -        | -       | yes      | yes     | yes
            """;

    /**
     * Spring's own page for errors. Every failed request is forwarded to it, and it shows only that
     * request's error, so it is not an endpoint anybody calls.
     */
    private static final Set<String> NOT_CALLED_BY_CLIENTS = Set.of("ANY /error");

    /** Everybody who can send a request, in the order of the table's columns. */
    enum Caller {
        NO_LOGIN,
        NO_ROLE,
        GARDENER,
        KITCHEN,
        ADMIN
    }

    /** One line of the table. */
    record Endpoint(String method, String path, Set<Caller> allowed) {

        /** E.g. {@code GET /api/v1/crops}. */
        String name() {
            return method + " " + path;
        }

        boolean reads() {
            return method.equals("GET");
        }

        boolean allows(Caller... roles) {
            return Arrays.stream(roles).anyMatch(allowed::contains);
        }
    }

    static final List<Endpoint> ENDPOINTS = TABLE.lines()
            .skip(1)
            .filter(line -> !line.isBlank() && !line.startsWith("#"))
            .map(AccessTable::parse)
            .toList();

    private AccessTable() {}

    /** The names of every endpoint the application answers, found in Spring's own list of them. */
    static Set<String> endpointsOf(ApplicationContext application) {
        return application.getBeansOfType(RequestMappingInfoHandlerMapping.class).values().stream()
                .flatMap(mapping -> mapping.getHandlerMethods().keySet().stream())
                .flatMap(AccessTable::namesOf)
                .filter(name -> !NOT_CALLED_BY_CLIENTS.contains(name))
                .collect(toCollection(TreeSet::new));
    }

    private static Stream<String> namesOf(RequestMappingInfo mapping) {
        Set<RequestMethod> methods = mapping.getMethodsCondition().getMethods();
        List<String> names = methods.isEmpty()
                ? List.of("ANY")
                : methods.stream().map(RequestMethod::name).toList();
        return mapping.getPatternValues().stream().flatMap(path -> names.stream().map(name -> name + " " + path));
    }

    private static Endpoint parse(String line) {
        String[] cells = line.split("\\|");
        Caller[] callers = Caller.values();
        if (cells.length != 2 + callers.length) {
            throw new IllegalArgumentException("Every line needs a method, a path and an answer for each caller: " + line);
        }
        Set<Caller> allowed = EnumSet.noneOf(Caller.class);
        for (Caller caller : callers) {
            String answer = cells[2 + caller.ordinal()].strip();
            if (answer.equals("yes")) {
                allowed.add(caller);
            } else if (!answer.equals("-")) {
                throw new IllegalArgumentException("Only \"yes\" and \"-\" are answers: " + line);
            }
        }
        return new Endpoint(cells[0].strip(), cells[1].strip(), allowed);
    }
}
