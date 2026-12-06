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

- Web app: http://localhost:5173 (the start page shows whether the API responds)
- API health: http://localhost:8080/actuator/health
- OpenAPI document: http://localhost:8080/v3/api-docs
- PostgreSQL: `localhost:5432`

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
```

Set `API_PROXY_TARGET` to proxy to another API address.
