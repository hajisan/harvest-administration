# 3. API contract, versioning and session-based authentication

- Status: Accepted
- Date: 2026-12-04

## Context

The API serves a web app (PWA) now, and native apps are expected later. Old app versions stay installed on devices after the API changes. Authentication must be secure in the browser and understandable to the developer, who reviews code written by an AI agent and has limited prior experience with authentication.

## Decision

- **OpenAPI:** the API is described in an OpenAPI document generated from the code (springdoc). The document is the contract and the documentation, and the TypeScript client and types in the web app are generated from it.
- **Versioning:** all endpoints are under `/api/v1/`. Breaking changes go to a new version, and older versions are kept until clients have moved. Added 2026-12-23: until the first version is in production, breaking changes within v1 are allowed, because the web app is the only client and is released together with the API. An example is #175, which replaced a `PUT` with a `PATCH`. After that, the rule applies as written.
- **Session-based authentication with Spring Security:** the user logs in through a login endpoint and receives an `HttpOnly`, `Secure`, `SameSite` session cookie. No OAuth2 and no external identity provider in the MVP. Details in ADR-0006.
- **CSRF protection is enabled,** because the browser sends the session cookie automatically. The SPA reads the CSRF token from a cookie and sends it in a header on every state-changing request.
- **Same origin:** the web app and the API are served from the same host (the reverse proxy routes `/api` to the backend). CORS is therefore not needed in `stage` and `prod`. Locally, the Vite dev server proxies `/api`.
- **Authorisation in the API:** what a user may do is decided in the API from the user's roles, e.g. only gardeners may change prices.

## Consequences

- One login mechanism that the developer understands and can review, built from standard Spring Security components.
- Session cookies with `HttpOnly` are not readable from JavaScript, which is safer in the browser than storing tokens there.
- Native apps fit less naturally with cookies. When they are built, token-based login (e.g. through an identity provider) will be added next to or instead of sessions. Roles and business rules stay in the API, so the change is limited to the authentication layer.
