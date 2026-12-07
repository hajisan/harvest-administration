# harvest-administration

Web app (MVP) for a small organic market garden: register weighed harvest per customer on a tablet, keep one central price list, and get period overviews and monthly statements per customer.

- Architecture decisions: [`docs/adr/`](docs/adr/)
- Data model: [`docs/design/data-model.md`](docs/design/data-model.md)
- User stories: [`docs/krav/user-stories.md`](docs/krav/user-stories.md)

## Repository layout

```
apps/api/    Spring Boot 4 REST API (Java 21, Maven, PostgreSQL, Flyway)
apps/web/    React + TypeScript + Vite PWA
infra/       Docker Compose for local development (deployment comes later)
docs/        ADRs, design and requirements
```

## Prerequisites

- Java 21 (`JAVA_HOME` must point to a JDK 21)
- Node.js 22 and npm
- Docker (Docker Desktop, OrbStack or similar). The API tests use Testcontainers and need a running Docker daemon.

## Run everything locally with Docker Compose

```sh
cp infra/.env.example infra/.env        # then choose your own local password
docker compose -f infra/docker-compose.yml --env-file infra/.env up --build
```

- Web app: http://localhost:5173 (log in with the first administrator, see below)
- API health: http://localhost:8080/actuator/health
- OpenAPI document: http://localhost:8080/v3/api-docs
- PostgreSQL: `localhost:5432`

### First user

Users are created by an administrator, so the first administrator is created on start-up while the database has no users. Set these in `infra/.env` (fictional values are fine locally), start the stack, and log in with the e-mail and password:

```sh
BOOTSTRAP_ORGANISATION_NAME=Example Farm
BOOTSTRAP_ADMIN_NAME=Demo Gardener
BOOTSTRAP_ADMIN_EMAIL=gardener@example.com
BOOTSTRAP_ADMIN_PASSWORD=choose-a-local-password
```

The administrator gets the roles `GARDENER` and `ADMIN`. Once a user exists, the variables are ignored and can be removed.

Stop with `docker compose -f infra/docker-compose.yml down`. Add `-v` to delete the database volume as well.

## API (`apps/api`)

```sh
cd apps/api
./mvnw verify                  # build, unit and integration tests (Testcontainers)
./mvnw spring-boot:test-run    # run the API with a throwaway PostgreSQL container
./mvnw spring-boot:run         # run against the Compose database (DATABASE_URL, DATABASE_USERNAME, DATABASE_PASSWORD)
```

Schema changes are Flyway migrations in `src/main/resources/db/migration/`.

## Web (`apps/web`)

```sh
cd apps/web
npm ci
npm run dev           # dev server on :5173, proxies /api and /actuator/health to :8080
npm run lint          # ESLint
npm run format:check  # Prettier (npm run format to fix)
npm test              # Vitest
npm run build         # type check and production build with service worker
npm run api:types     # regenerate src/api/schema.d.ts from apps/api/openapi.json
```

Set `API_PROXY_TARGET` to proxy to another API address.

## API contract and generated types

The OpenAPI document is the contract between the API and the web app (ADR-0003). It is committed as `apps/api/openapi.json`, so every change to the API shows up in the pull request. The web app calls the API through `apiClient` in `apps/web/src/api/client.ts` (openapi-fetch), typed by `apps/web/src/api/schema.d.ts`, which is generated from the contract with openapi-typescript. Neither file is edited by hand.

When you change the API:

```sh
(cd apps/api && ./mvnw verify)      # a test writes apps/api/openapi.json
(cd apps/web && npm run api:types)  # regenerates apps/web/src/api/schema.d.ts
```

Commit both files. CI fails if either one is out of date.

## Versions and releases

Versions follow [Semantic Versioning](https://semver.org/) and are derived from [Conventional Commits](https://www.conventionalcommits.org/) by [release-please](https://github.com/googleapis/release-please). The API and the web app share one version.

1. Every merge to `main` updates an open release PR with the next version and the CHANGELOG. Before 1.0.0, `feat` and breaking changes bump the minor version and `fix` bumps the patch version.
2. Merging the release PR creates the tag (`vX.Y.Z`), a GitHub release, and updates `CHANGELOG.md`, `version.txt`, `apps/api/pom.xml` and `apps/web/package.json`.
3. The tagged commit is promoted `main` → `stage` → `prod` with pull requests.

The release PR is opened by GitHub Actions, so CI does not run on it. The repository admin can merge it without the CI check (it only changes the CHANGELOG and version numbers).
