# CLAUDE.md – repository

Technical context for this repository. It is a **public** repository, so this file must never contain confidential information about the case company (prices, revenue, quantities, organic certification number, personal names).

The full project context (thesis requirements, the case, interviews, analysis of the company's spreadsheets) lives in `../../CLAUDE.md`, outside this repository. Claude Code loads both files when started here.

## Working with me

- Reply to me in **Danish**. Code, code comments, commit messages, issues, PR titles and descriptions are in **English**.
- No emojis, and no generic AI phrasing.
- Be direct. Say so if something is a bad idea or if there is a better option.
- Ask before decisions that are hard to undo: tech stack, data model, architecture, deleting files or data.
- Push, force-push, deleting branches and merging to `stage`/`prod` only when I ask.

## Screens, stories and ADRs

- When a screen and a user story or ADR disagree, decide which one is right and correct the other in the same PR or in a docs PR. Neither the screen nor the story wins automatically.
- Design and texts from the design prototype enter this repository only with neutral names (e.g. "Høst", "Restaurant A", "Restaurant B", "Gårdbutik"). The farm's name is read from the organisation settings.

## The product

A web app (MVP) for a small organic market garden that today tracks its harvest in spreadsheets. The garden supplies two restaurants and a farm shop.

MVP scope (to be confirmed with the garden, prioritised with MoSCoW):

- **Must:** the weekly harvest plan, the kitchens' orders and today's harvest, register harvested and weighed produce per customer on a tablet, one central price list (price per kg with validity period), period overview and monthly statement per customer in kg and DKK.
- **Later:** farm shop, processed products, Bluetooth scale.

Constraints from the field:

- Used in the field, in the barn (weighing) and in the office. Cold or wet hands and gloves: large touch targets, few steps, minimal typing.
- Mobile data but probably no Wi-Fi in the barn. Entries must not be lost on a flaky connection.
- Weights are recorded in **grams**, net of container weight (tare). Containers with known tare should be selectable so tare is subtracted automatically. Manual entry must always be possible.
- The data must support documentation for the organic inspection at least as well as the current spreadsheet does.
- **Web Bluetooth is not available in Safari or any other browser on iPad/iPhone** (WebKit). It works in Chrome on Android and desktop. A Bluetooth scale is therefore a Could have and must not block the tablet flow.

## Domain glossary

| Danish (UI, report) | English (code) | Meaning |
| --- | --- | --- |
| Afgrøde | Crop | A vegetable, herb, flower or fruit that is grown. Grouped in categories. |
| Kategori | Category | E.g. cabbages, salads and leaves, herbs, roots, squash, onions, flowers, berries and fruit |
| Høstliste | Harvest plan | The weekly estimate of what can be harvested in the coming week |
| Høstopgørelse | Harvest record | What was actually harvested and weighed |
| Vejning | Weighing | One registration: date, crop, customer, net weight in grams, optional container |
| Beholder | Container | A container with its own tare, e.g. deli tub (kondibøtte), 0.5 L, 1 L, 3 L, 5 L, crate, half crate, bread crate. The only unit of quantity in the harvest plan and orders |
| Aftager / kunde | Customer | The two restaurants and the farm shop, more later |
| Pris pr. kg | Price per kg | Price for a crop, valid for a period, possibly per customer |
| Sæsonpris | Seasonal price | A price that applies to a given period of the year |
| Månedsopgørelse | Monthly statement | Basis for the monthly invoice per customer |
| Økologikontrol | Organic inspection | Authority inspection that relies on the harvest records |
| Gård | Organisation | A farm. All business data belongs to one organisation |
| Plantefamilie | Plant family | Botanical family of a crop, used for filtering and crop rotation |
| Sæson | Season | A named period in weeks, defined per organisation, may span the year boundary |
| Standardpris | Default price | Price per kg for a crop in a period, used when no customer price exists |
| Kundepris | Customer price | An exception to the default price for one customer in a period |
| Høstlistelinje | Harvest plan item | One crop on the week's harvest plan, with status and quantity |
| Bestillingslinje | Order line | A kitchen's order for one crop on one day. Also what is harvested and weighed against |
| Dagens høst | Today's harvest | The day's order lines per customer, marked as harvested |
| Levering | Delivery | A customer and a date with at least one weighing for the customer. Not registered separately |
| Linje uden vejning | Unweighed line | A line for something that is not weighed, e.g. flowers: text, quantity and price per piece for a customer and a day. Registered in Vejning or added on the monthly statement |
| Opgørelsesversion | Statement version | A sent, unchangeable snapshot of a monthly statement |

Use these names consistently in code, UI and docs. The data model is in `docs/design/data-model.md`.

## Tech stack

Decided 2026-12-04. The reasoning is in `docs/adr/` (ADR-0002 to ADR-0008). Follow the ADRs, and ask before deviating from them.

- **Backend (`apps/api/`):** Java 21, Spring Boot 4.x (newest stable at setup), REST API under `/api/v1/`, OpenAPI via springdoc, Spring Security, Flyway migrations, JUnit and Testcontainers.
- **Database:** PostgreSQL. Validity periods as `daterange` with exclusion constraints against overlaps. Money as `numeric`, weights as integer grams.
- **Authentication:** Spring Security with server-side sessions. No OAuth2 and no external identity provider in the MVP. `HttpOnly` session cookie, CSRF enabled (`CookieCsrfTokenRepository`), passwords hashed with a standard `PasswordEncoder`, roles `GARDENER`, `KITCHEN` and `ADMIN` (a user can hold several) enforced with `@PreAuthorize`. Web and API on the same origin, so no CORS in `stage`/`prod`.
- **Frontend (`apps/web/`):** React, TypeScript and Vite, delivered as a PWA. API client and types generated from the OpenAPI document. Login against the API's login endpoint, CSRF token sent in a header.
- **Data model principles:** every business record belongs to an organisation (farm). Plant family is an entity. Seasons are defined per organisation and may span the year boundary. Dates are stored as dates, ISO week numbers are for display and input.
- **Local development:** Docker Compose with PostgreSQL, API and web. The Vite dev server proxies `/api`.
- **Hosting:** one Hetzner Cloud VM in the EU. `stage` and `prod` as two separate Compose projects behind Caddy (automatic HTTPS). Terraform and Ansible in `infra/`. Images in GitHub Container Registry, deployed by GitHub Actions on push to `stage` or `prod`.

My background: Java and Spring Boot, HTML, CSS, JavaScript. Some Python, TypeScript and Astro. DevOps experience with Ansible, AWS and Docker. Limited experience with authentication: explain auth-related code before I approve it.

## Backend architecture

The backend is packaged by feature, as decided in [ADR-0009](docs/adr/0009-backend-architecture-package-by-feature.md). New stories follow it:

- One package per feature (`auth`, `users`, `containers`, `crops` ...). Controller, service, repository, entity and request/response records of a feature live together, package-private where possible.
- Controller → service → repository. Controllers never use repositories, and entities never leave the API: controllers return response records.
- Access control is `@PreAuthorize` on the service. The organisation comes from the logged-in user, never from the request.
- Another feature's data is reached through its service, never its repository or entity. The only exception is `users`, which works on `auth.AppUser` and `auth.AppUserRepository`.
- `common` holds what every feature shares: `OrganisationOwnedEntity`, `NotFoundException`, `ConflictException`, `InvalidValueException` and the one `ApiExceptionHandler`. Throw these instead of adding local `@ExceptionHandler` methods.
- `ArchitectureTests` checks the rules in `./mvnw verify`. Ask before changing a rule or adding an exception.

## Design system (web)

The look of the web app comes from the project's design system. Its source (styleguide, component previews) lives outside this repository. What the app uses is copied in:

- `apps/web/src/styles/tokens.css`: every colour role, palette step, spacing, radius, size and font. The customer palette is `--customer-<key>` (`blaabaer`, `kobber`, `hindbaer` ...), with `-soft`, `-ink` and `--on-customer-<key>`.
- `apps/web/src/styles/components.css`: the design system's component classes with the prefix `hv-` (`hv-btn`, `hv-topbar`, `hv-banner` ...). Keep it a copy: app-specific layout and additions go in `apps/web/src/index.css`.
- `apps/web/src/styles/fonts/`: Atkinson Hyperlegible Next and Bitter as woff2 with their OFL licences, self-hosted so the app works offline.
- `apps/web/src/ui/`: small React components that wrap the `hv-` classes (`Icon`, `Banner` ...). `apps/web/src/shell/`: the top bar, bottom navigation, profile menu and settings menu.
- Icons are Lucide via `lucide-react`, drawn with `Icon` (1.75 stroke, `icon-md`). Use the icon the design system assigns to a meaning. Never characters such as ‹ › ⋯ as icons.
- Tabs live in `apps/web/src/shell/tabs.ts` and settings pages in `apps/web/src/shell/settings.ts`: a story adds its page there with one line. Who sees it follows `pageAccess`.
- Texts and dates follow `docs/design/ui-text.md`. Dates and weeks are written with `apps/web/src/weeks/dateText.ts`.

Rules:

- **Tokens only.** Components, pages and `index.css` use the role variables (`var(--primary)`, `var(--on-surface)`), never hex values, `rgb()` or palette steps where a role exists. `apps/web/src/designRules.test.ts` fails on a colour value outside `tokens.css` and on the middle dot.
- **Ask before inventing.** Anything visual that the design system does not describe (a new colour, icon, component or layout) needs my answer before it is built. Do not make it up.
- Build a component only when a page uses it.

## Build, test and run

Requires Java 21, Node.js 22 and a running Docker daemon (Testcontainers). Base package: `dk.harvestadmin`, with sub-packages per domain (`dk.harvestadmin.auth`, `dk.harvestadmin.weighing`, `dk.harvestadmin.prices` ...), not per layer.

```sh
# API
cd apps/api && ./mvnw verify                 # build and all tests
cd apps/api && ./mvnw spring-boot:test-run   # run with a throwaway PostgreSQL container

# Web
cd apps/web && npm ci
cd apps/web && npm run lint && npm run format:check && npm test && npm run build
cd apps/web && npm run api:types              # regenerate src/api/schema.d.ts from apps/api/openapi.json
cd apps/web && npm run dev                    # :5173, proxies /api and /actuator/health to :8080

# Whole stack
cp infra/.env.example infra/.env
docker compose -f infra/docker-compose.yml --env-file infra/.env up --build

# Verification stack for browser checks (fictional data, runs next to the dev stack)
docker compose -p harvest-verify -f infra/docker-compose.verify.yml up --build -d   # web :15173, API :18080, db :55432
docker compose -p harvest-verify -f infra/docker-compose.verify.yml down -v

# Server and deploy (throwaway containers and fictional data, never the real server)
infra/deploy/check.sh          # stage and prod behind the proxy with the real images, on free ports, and a restored backup
infra/ansible/check.sh         # the playbook, the deploy and backup users, backup and restore, and the deploy scripts from main to prod and back
```

- Browser checks: always against the verification stack, never the dev stack (it holds my own data and runs on the fixed ports). Start it, wait until `curl http://localhost:18080/actuator/health` answers `UP`, log in as `verify-admin@example.com` / `verify-admin-password`, and take it down with `down -v` afterwards. The bootstrap password is temporary (US-AU-06): the first login after a start lands on `/skift-adgangskode`, where scripts choose `verify-admin-chosen-password` and use it for later logins. Always pass `-p harvest-verify`, so a `COMPOSE_PROJECT_NAME` in `infra/.env` cannot change the project. Never read `infra/.env`. The database is empty on every start (`tmpfs`).
- Offline checks (US-OF-02) need the built version: `npm run build`, then `vite preview`. The service worker that opens the app without a connection does not exist in the dev server. Give `vite preview` its own `--port`, and set `API_PROXY_TARGET` to the stack's API. Playwright's `route` does not see requests that pass through a service worker in WebKit, so faults (no connection, 500, a lost answer) are made in a local proxy between the app and the API.
- Playwright lives outside the repository in `~/.cache/harvest-playwright`: `playwright` 1.64.1 (pinned), which uses Chromium revision 1248 and WebKit revision 2370 already in `~/Library/Caches/ms-playwright`, so no browser download. Do not install Playwright in the repository or upgrade it without asking: a newer version wants newer browsers. Run every browser check in **both Chromium and WebKit**: the farm's devices are iPhones and iPads, and every browser on them uses WebKit. Check at iPad size in landscape (1180×820) and phone size (390×844) in each engine and look at the screenshots. `node ~/.cache/harvest-playwright/check-login.mjs <screenshot-dir>` is a ready login check in both engines at both sizes. It handles both the first login (chooses the new password) and later ones. Scripts for a story go in the session's scratchpad and import `playwright` from there, e.g. with `NODE_PATH=~/.cache/harvest-playwright/node_modules` for CommonJS, or by placing the script in `~/.cache/harvest-playwright`.
- Playwright makes PDFs in Chromium only (`page.pdf()`), not in WebKit. To check a printout in WebKit, use `~/.cache/harvest-playwright/webkit-print/print-page`, which prints a page of the verification stack with the system's WebKit (source and usage in `print-page.swift` beside it). `~/.cache/harvest-playwright/print-41.sh <out-dir>` runs both engines for the monthly statement and is the example to copy.

- API contract: `apps/api/openapi.json` is written by `OpenApiContractTests` during `./mvnw verify`, and `apps/web/src/api/schema.d.ts` is generated from it with `npm run api:types`. Never edit either by hand. Workflow: change the API → `./mvnw verify` → `npm run api:types` → commit both files. CI fails if either is out of date. Web code calls the API through `apiClient` in `apps/web/src/api/client.ts` (openapi-fetch, same origin, cookies included).
- openapi-typescript declares a peer dependency on TypeScript 5. An `overrides` entry in `apps/web/package.json` makes it use the project's TypeScript 6. Remove it when openapi-typescript supports TypeScript 6.
- TypeScript is pinned to 6.0 because typescript-eslint does not support TypeScript 7 yet.
- Authentication (US-AU-01, ADR-0006): session login under `/api/v1/auth/` (`login`, `logout`, `me`), code in `dk.harvestadmin.auth`. Public: login, logout, `/actuator/health`, `/v3/api-docs`. Everything else returns 401 without a session, and every POST/PUT/PATCH/DELETE needs the `X-XSRF-TOKEN` header (403 otherwise), which `apiClient` adds. The first admin is created from `BOOTSTRAP_*` variables while no users exist (see README).

## Repository layout (starting point, may evolve)

```
harvest-administration/
├── CLAUDE.md
├── README.md
├── apps/
│   ├── api/            # backend
│   └── web/            # frontend
├── infra/              # docker compose, IaC, deployment
├── docs/
│   ├── adr/            # architecture decision records
│   ├── krav/           # user stories, requirements, MoSCoW (anonymised)
│   └── design/         # domain model, diagrams, flows
└── .github/
    └── workflows/      # CI, tests, release
```

## Public repository rules

- Confidential material (the company's spreadsheets, real prices and quantities, invoices, interviews, meeting notes, observations, logbook) stays **outside** this repository in the parent folders. Never copy it in here.
- Docs in `docs/` must be safe to publish: no real prices or quantities, roles instead of names (e.g. "the head gardener").
- Test and seed data are fictional. Importing the company's real data happens from files outside the repository, and imported data is never committed.
- No secrets in the repository or its history. Use `.env` (git-ignored) and `.env.example`. Secret scanning should be enabled on GitHub.
- Check `git status` and the staged diff before every commit.

## Code standard

- Clean code: small, well-named functions, clear layers, no dead code.
- All names, comments and code docs in English.
- Comments explain **why**, not what each line does. Public functions and classes have short, readable doc comments.
- Formatting and linting run automatically (tools chosen with the stack).

## Tests

- Unit tests for domain logic: price lookup by period and customer, tare subtraction, totals in kg and DKK, monthly statements, weighings without a valid price.
- Integration tests for API and database (e.g. Testcontainers or similar).
- E2E tests of the key flows at tablet size (register a weighing, view the monthly overview) once the UI is stable.
- Coverage target: **about 80 % on domain and service layers**. Coverage is a guide, not a goal. Prioritise business rules.
- Write or update tests together with code changes. Run the tests before saying something works.

## Git, branches and versioning

```
feature/* ──PR──> main ──promote──> stage ──promote──> prod
```

- `main`: integration branch. All feature and fix branches start from `main` and are merged back via PR. CI (lint, build, test) must pass before merge.
- `stage`: test environment. Updated from `main`, with a merge commit, when a set of changes should be tested together (and possibly shown to the garden).
- `prod`: what runs in production. Updated only from `stage`, with a merge commit. It gets the images that were tried in `stage`, after my approval in GitHub.
- Never commit directly to `main`, `stage` or `prod`.
- Urgent production fixes: `hotfix/<issue>-...` from `prod`, merged to `stage`, then `stage` to `prod`, and then the fix to `main` in a PR of its own. `prod` only takes images that were tried in `stage`.
- Branch names: `feature/<issue>-short-description`, `fix/<issue>-short-description`.
- All changes go through pull requests that reference an issue (`Closes #12`).
- Commit messages follow **Conventional Commits** (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`, `feat!:` / `BREAKING CHANGE:`).
- Automatic semantic versioning (`MAJOR.MINOR.PATCH`) from commit types with release-please: `fix` gives patch, `feat` gives minor, breaking change gives major. release-please keeps a release PR open on `main`. A release marks a version that is shown or evaluated (e.g. at a meeting with the garden). The release PR stays open and collects changes until then. The flow is: merge the release PR, tag, PR `main` to `stage`, deploy, PR `stage` to `prod`, approve (ADR-0008) (see "Versions and releases" in `README.md` and "Deploy from GitHub" in `infra/README.md`).

## Project management

- Work is tracked as issues in **GitHub Projects** (kanban). Claude may create and update issues, labels and PRs with `gh` when I ask.
- User stories have acceptance criteria and a MoSCoW priority.
- Larger architectural decisions are recorded as ADRs in `docs/adr/`.
