# 7. Frontend: React and TypeScript as a PWA

- Status: Accepted
- Date: 2026-12-04

## Context

The app is used on phones and iPads in the field, in the barn (weighing) and in the office, often with cold or wet hands. The connection in the barn can be unreliable, and registrations must not be lost. Native iOS and Android apps are expected later.

## Decision

The web app is a React single-page application in TypeScript, built with Vite and delivered as a Progressive Web App (PWA). It lives in `apps/web/`.

- The API client and types are generated from the OpenAPI contract (ADR-0003).
- Login posts credentials to the API's login endpoint and relies on the session cookie. The CSRF token is sent in a header on state-changing requests (ADR-0006).
- The web app is served from the same host as the API, so no CORS is needed in `stage` and `prod`. Locally, the Vite dev server proxies `/api`.
- The UI is designed for touch first: large targets, few steps, minimal typing.
- Offline: the app can be installed, and weighings can be queued locally and sent when the connection returns. The extent of offline support is decided in the user stories.

## Alternatives considered

- **Server-rendered pages (Thymeleaf, htmx):** see ADR-0002.
- **Other frameworks (e.g. Svelte, Vue):** viable, but React has the largest ecosystem and leads directly to React Native.

## Consequences

- Native apps can later be built with React Native using the same language and patterns, and possibly some shared code.
- The frontend is a separate build and deployment from the API.
- Offline queuing adds complexity (conflicts, duplicates) and needs careful tests.
- Web Bluetooth is not available on iPad or iPhone, so a Bluetooth scale cannot be required in the PWA.
