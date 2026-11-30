# CLAUDE.md – repository

Technical context for this repository. It is a **public** repository, so this file must never contain confidential information about the case company (prices, revenue, quantities, organic certification number, personal names).

The full project context (thesis requirements, the case, interviews, analysis of the company's spreadsheets) lives in `../../CLAUDE.md`, outside this repository. Claude Code loads both files when started here.

## Working with me

- Reply to me in **Danish**. Code, code comments, commit messages, issues, PR titles and descriptions are in **English**.
- No emojis, and no generic AI phrasing.
- Be direct. Say so if something is a bad idea or if there is a better option.
- Ask before decisions that are hard to undo: tech stack, data model, architecture, deleting files or data.
- Push, force-push, deleting branches and merging to `stage`/`prod` only when I ask.

## The product

A web app (MVP) for a small organic market garden that today tracks its harvest in spreadsheets. The garden supplies two restaurants and a farm shop.

MVP scope (to be confirmed with the garden, prioritised with MoSCoW):

- **Must:** register harvested and weighed produce per customer on a tablet, one central price list (price per kg with validity period), period overview and monthly statement per customer in kg and DKK.
- **Later:** harvest plan (the weekly estimate of what can be harvested), farm shop, processed products, Bluetooth scale.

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
| Beholder | Container | Kondibøtte, 0.5 L, 1 L, 3 L, 5 L, bread crate, with a known tare weight |
| Aftager / kunde | Customer | The two restaurants and the farm shop, more later |
| Pris pr. kg | Price per kg | Price for a crop, valid for a period, possibly per customer |
| Sæsonpris | Seasonal price | A price that applies to a given period of the year |
| Månedsopgørelse | Monthly statement | Basis for the monthly invoice per customer |
| Økologikontrol | Organic inspection | Authority inspection that relies on the harvest records |

Use these names consistently in code, UI and docs.

## Tech stack

**Not decided yet.** The choice must be justified in the report (customer needs, tablet use, my experience, operations, future development into a platform). Fixed requirements:

- Responsive web app that works well on tablet and phone (possibly a PWA).
- Local development in **Docker** (docker compose).
- Monorepo on GitHub.
- A relational database is likely.

My background: Java and Spring Boot, HTML, CSS, JavaScript. Some Python, TypeScript and Astro. DevOps experience with Ansible, AWS and Docker.

When the stack is chosen, update this section with languages, frameworks, versions and the exact commands to build, test and run.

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
- `stage`: test environment. Updated from `main` when a set of changes should be tested together (and possibly shown to the garden).
- `prod`: what runs in production. Updated only from `stage`.
- Never commit directly to `main`, `stage` or `prod`.
- Urgent production fixes: `hotfix/<issue>-...` from `prod`, merged to `prod` and then back to `main`.
- Branch names: `feature/<issue>-short-description`, `fix/<issue>-short-description`.
- All changes go through pull requests that reference an issue (`Closes #12`).
- Commit messages follow **Conventional Commits** (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`, `feat!:` / `BREAKING CHANGE:`).
- Automatic semantic versioning (`MAJOR.MINOR.PATCH`) from commit types: `fix` gives patch, `feat` gives minor, breaking change gives major. Releases to `prod` are tagged (tool, e.g. semantic-release or release-please, chosen with the stack).

## Project management

- Work is tracked as issues in **GitHub Projects** (kanban). Claude may create and update issues, labels and PRs with `gh` when I ask.
- User stories have acceptance criteria and a MoSCoW priority.
- Larger architectural decisions are recorded as ADRs in `docs/adr/`.
