# 2. Backend: Spring Boot REST API on Java 21

- Status: Accepted
- Date: 2026-12-04

## Context

The MVP replaces part of a spreadsheet-based harvest registration for a small organic market garden. It is the first small part of a larger application. A web app (PWA) comes first, and native iOS and Android apps, possibly desktop, are expected later.

All clients will talk to the backend over HTTP and JSON, so the backend language does not matter to them. What matters is that the backend:

- exposes the business logic (prices, tare, period totals, monthly statements, roles) once, for all clients,
- is robust and maintainable over a long time,
- can be reviewed critically by the developer, because most of the code is written by an AI agent.

The developer's strongest background is Java and Spring Boot.

## Decision

The backend is a Spring Boot 4.x application on Java 21, exposing a REST API. It lives in `apps/api/`.

- All business rules live in the backend, not in the clients.
- Spring Security with session-based login, CSRF protection and roles (see ADR-0003 and ADR-0006).
- Flyway for database migrations.
- Unit tests for domain logic, integration tests with Testcontainers against PostgreSQL.
- The newest stable Spring Boot 4.x release at the time of setup is used.

## Alternatives considered

- **Spring Boot with server-rendered pages (Thymeleaf, htmx):** fewest moving parts, but fits poorly with native apps and offline use.
- **Kotlin with Spring Boot:** same ecosystem and shared language with Android, but a new language on top of everything else in a short project.
- **TypeScript backend (e.g. NestJS):** one language across the stack, but least experience and harder to review the agent's code.

## Consequences

- The developer can review the agent's code where it matters most: domain logic, pricing rules and tests.
- Mature, well-documented libraries cover security, OpenAPI, migrations and testing.
- Two languages in the repository (Java and TypeScript). Shared types are generated from the OpenAPI contract rather than written twice.
- Java 25 is also an LTS release. Moving from 21 to 25 later is expected to be low risk.
