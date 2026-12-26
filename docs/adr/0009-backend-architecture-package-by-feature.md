# 9. Backend architecture: package by feature

- Status: Accepted
- Date: 2026-12-09

## Context

The API (ADR-0002) started with three packages: `auth`, `containers` and `crops`. Each was organised by feature, and inside each package the classes had fixed roles: a controller, a service, a repository, an entity, and request and response records. The structure was never written down, and the packages had started to differ: three ways of turning exceptions into error responses, several exception classes that differed only in their message, and the crops package querying the container entity directly.

The larger stories (prices, weighing, harvest plan, orders) are about to be built, mostly by an AI agent. The developer reviews the code, so the structure must be predictable, and the rules that matter must be checked by tests rather than by memory.

## Decision

### Packages by feature, layers inside each package

The base package is `dk.harvestadmin`. Each feature has one package directly under it, e.g. `auth`, `users`, `containers`, `crops`, and later `prices` and `weighing`. A package holds everything the feature needs, in these roles:

| Role | Example | Responsibility |
| --- | --- | --- |
| Controller | `CropController` | HTTP: paths, status codes, OpenAPI annotations, request validation (`@Valid`). Turns entities into response records. No business rules. |
| Request and response records | `CropRequest`, `CropResponse` | The JSON the API accepts and returns. The only types in the API contract. |
| Service | `CropService` | Use cases and access control: `@PreAuthorize`, organisation scoping, transactions, rules that span several entities. |
| Repository | `CropRepository` | Spring Data access to one entity. |
| Entity | `Crop` | The table row and the rules about its own values (e.g. a name of 1 to 60 characters). |

These are the layers of MVC, grouped per feature instead of per layer. The controller is the C. The service, repository and entity make up the M, with the business logic in the service and the entity. The V is not server-rendered: the response records are the view of the data, and the React app (ADR-0007) draws them. A reader who knows a `controller/`, `service/`, `model/` layout finds the same classes here, only placed next to the other classes of the same feature.

Package by feature was chosen over package by layer because:

- A story touches one feature at a time. Its controller, service, repository, entity and records are in one folder instead of spread over five.
- Classes that only the feature uses can be package-private, so Java itself hides them from other features. Package by layer forces almost everything to be `public`.
- A feature can be moved, split or removed as a unit, which keeps the door open for the platform the project may grow into.
- Dependencies between features become visible as imports from another feature package, and can be tested (below).

### Direction of the layers

- A controller calls a service. A controller never uses a repository directly.
- A service calls repositories, entities and, when it needs another feature, that feature's service.
- Entities never leave the API. Controllers return response records, never entities, so the contract does not change when a table does, and fields such as password hashes cannot leak.
- A feature never uses another feature's repositories or entities, not even in a query string. It asks the other feature's service. Other public types of a feature (services, records, enums such as `Role`, the logged-in user `AuthenticatedUser`) may be used.
- The packages have no cycles between them.

**One exception:** `users` (user administration) uses `auth`'s `AppUser` and `AppUserRepository`. The user account is what `auth` logs in, so `auth` owns it. Administration of accounts is a separate feature with its own endpoints, but it changes the same entity. Wrapping the entity in an `auth` service would only pass calls through. The exception is named in the architecture tests, so no other feature can use it.

### Access control and organisation

- Access is checked in the service with `@PreAuthorize` on every public method (or on the class). The URL rules in `SecurityConfig` are a second line, not the only one (ADR-0006).
- The organisation always comes from the logged-in user's session (`AuthenticatedUser.organisationId()`), never from the request: no path variable, query parameter or request field carries an organisation. Records in other organisations are answered as not found (ADR-0005).
- `auth` is exempt from the `@PreAuthorize` rule: login, choosing one's own password and the operator's recovery command run before or without a role.

### What belongs in `common`

`common` holds what every feature uses and that belongs to no single feature:

- `OrganisationOwnedEntity`, the mapped superclass for entities that belong to an organisation (id and organisation id).
- The exception base classes `NotFoundException` (404), `ConflictException` (409) and `InvalidValueException` (400), and `ApiExceptionHandler`, the one place where exceptions become problem details (RFC 9457).

`common` never depends on a feature package. Code moves to `common` when at least two features need it and it has no feature's rules in it. Until then it stays in the feature that has it.

A new feature gets its own package when it has its own endpoints or its own table. A new entity that only exists as part of another feature (e.g. a plan item of a harvest plan) lives in that feature's package.

### Errors

Services and entities throw the common exceptions, and `ApiExceptionHandler` answers them with the status above and the exception's message as `detail`. The common exceptions are used directly, e.g. `new NotFoundException("Crop")`. A feature adds a subclass only when callers or tests must tell the case apart, e.g. `OwnAdminAccessException extends ConflictException`.

`IllegalArgumentException` in general is not turned into 400, because it is also thrown by libraries and by programming errors, and those must not be reported to the client as the client's fault. Rules about a value that bean validation cannot express throw `InvalidValueException`.

Login is the exception: `AuthController` builds its own responses, because the 429 answer with `Retry-After` is shared between login, which does not throw, and choosing a new password.

### Inheritance

Inheritance is used only where it removes real repetition:

- `OrganisationOwnedEntity` for the id and the organisation of every organisation-owned entity. The organisation id cannot be updated: a record never moves to another organisation.
- The common exception base classes.

No generic CRUD services, generic controllers or deep class hierarchies. Each service says what it does in its own methods, even when two services look alike, because the features will grow apart (prices have validity periods, weighings are never changed).

### Tests that enforce the rules

`ArchitectureTests` (ArchUnit) runs with the other tests in `./mvnw verify` and fails the build when:

1. a controller uses a repository,
2. a controller method returns an entity, also inside a generic type such as `List<Crop>`,
3. a feature uses another feature's repository or entity (except `users` → `auth`, above),
4. `common` uses a feature package,
5. the packages have a cycle,
6. a public method of a service in `containers`, `crops` or `users` (and in features added later) has no `@PreAuthorize`,
7. a request record has an `organisationId` field.

## Alternatives considered

- **Package by layer** (`controller/`, `service/`, `repository/`, `model/`): familiar from MVC teaching material, but a story is spread over many folders, everything must be `public`, and the boundaries between features cannot be tested.
- **Spring Modulith:** checks module boundaries and adds events between modules. It fits the same layout, but adds a dependency and concepts that the MVP does not need. ArchUnit, which Spring Modulith itself builds on, covers the rules above. A candidate if the features start to need events.
- **Generic base service and controller for master data:** would remove some lines from categories, plant families and containers, but hides what each endpoint does and makes the features harder to change separately.
- **No exception in the rules for `users`:** either keep user administration inside `auth` (one large package with two responsibilities), or wrap `AppUser` behind an `auth` service that returns records (a layer that only passes calls through).

## Consequences

- New stories follow one recipe, and the agent's code can be reviewed against it.
- The architecture tests catch the most important mistakes (a controller reaching into the database, an entity in the contract, a feature using another's tables) in CI instead of in review.
- Package-private classes stay hidden, so most of a feature's API is its service.
- Some code looks alike across features on purpose. It is cheaper to keep than a generic abstraction that every feature must bend to.
- Rules the tests cannot see (e.g. a JPQL string that names another feature's entity) still depend on review.
