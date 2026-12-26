# harvest-administration

Web app (MVP) for a small organic market garden: register weighed harvest per customer on a tablet, keep one central price list, and get period overviews and monthly statements per customer.

- Architecture decisions: [`docs/adr/`](docs/adr/)
- Data model: [`docs/design/data-model.md`](docs/design/data-model.md)
- User stories: [`docs/krav/user-stories.md`](docs/krav/user-stories.md)

## Repository layout

```
apps/api/    Spring Boot 4 REST API (Java 21, Maven, PostgreSQL, Flyway)
apps/web/    React + TypeScript + Vite PWA
infra/       Docker Compose for local development, and for stage and prod on the server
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

The administrator gets the roles `GARDENER` and `ADMIN`. The bootstrap password is temporary: at the first login the administrator must choose their own password before they can do anything else, and after that the bootstrap password no longer works. Once a user exists, the variables are ignored and can be removed.

If the only administrator forgets their password, the operator recovers it on the server: see "Recover the administrator's password" in [`infra/README.md`](infra/README.md#recover-the-administrators-password).

Stop with `docker compose -f infra/docker-compose.yml down`. Add `-v` to delete the database volume as well.

## Verification stack for browser checks

A second stack for checking changes in a browser, without touching the dev stack or its data. It runs next to the dev stack on other ports, and every value in it is fictional and written in `infra/docker-compose.verify.yml`, so it needs no `.env`.

```sh
docker compose -p harvest-verify -f infra/docker-compose.verify.yml up --build -d
docker compose -p harvest-verify -f infra/docker-compose.verify.yml down -v
```

| Service | Dev stack | Verification stack |
| --- | --- | --- |
| Web app | http://localhost:5173 | http://localhost:15173 |
| API | http://localhost:8080 | http://localhost:18080 |
| PostgreSQL | `localhost:5432` | `localhost:55432` |

- Log in with `verify-admin@example.com` and `verify-admin-password` (roles `GARDENER` and `ADMIN`, organisation "Example Farm"). The password is temporary like any bootstrap password, so the first login after a start goes to "Skift adgangskode". Choose `verify-admin-chosen-password` there, and use it for every later login until the stack is restarted.
- The database lives in memory (`tmpfs`), so it is empty every time the stack starts, and the administrator above is created again. Nothing from an earlier run is left.
- Always pass `-p harvest-verify`. Compose reads `infra/.env` from the folder of the compose file, and a `COMPOSE_PROJECT_NAME` there would otherwise win over the name in the file and make the two stacks collide.
- The web container has its own `node_modules` in an anonymous volume, apart from the host's and the dev stack's. `down -v` removes it.
- The API is ready when `curl http://localhost:18080/actuator/health` answers `UP`. The web container runs `npm ci` first, so it takes a little longer.

Browser checks use Playwright outside the repository, in `~/.cache/harvest-playwright`, at iPad size in landscape (1180×820) and phone size (390×844). See `CLAUDE.md`.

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
2. The release PR is merged when a version is shown or evaluated, e.g. at a meeting with the garden. Until then it stays open and collects the changes merged to `main`, so it is not merged after each feature PR.
3. Merging the release PR creates the tag (`vX.Y.Z`), a GitHub release, and updates `CHANGELOG.md`, `version.txt`, `apps/api/pom.xml` and `apps/web/package.json`.
4. The tagged commit is promoted with a pull request from `main` to `stage`, which deploys it (ADR-0008). `prod` is updated from `stage` the same way, with the images that were tried in `stage`, and after an approval.

The flow for a release is: merge the release PR → tag → PR `main` → `stage` → try it → PR `stage` → `prod` → approve. See "Deploy from GitHub" in [`infra/README.md`](infra/README.md#deploy-from-github), also for going back to an earlier version.

Pull requests to `main` are squash-merged, and those to `stage` and `prod` get a merge commit. With a squash merge, the commit on `main` gets only the PR title as its message. The PR description is not part of the commit, so the title alone decides the version bump and the CHANGELOG line.

Version 1.0.0 is released at hand-in. Just before, a pull request sets `"release-as": "1.0.0"` for the package `.` in `release-please-config.json`, and the release PR then proposes 1.0.0. After 1.0.0 is released, a new pull request removes the line again, because release-please would otherwise keep proposing 1.0.0.

release-please opens and updates the release PR with the repository secret `RELEASE_PLEASE_TOKEN`, so CI runs on it like on any other PR and it is merged without bypassing the `CI result` check. The token is a fine-grained personal access token for this repository only, with read and write access to Contents and Pull requests. When it expires, create a new one and replace the secret. Without the secret the workflow falls back to `GITHUB_TOKEN`: the release PR is still kept up to date, but GitHub waits for an approval before CI runs on it.
