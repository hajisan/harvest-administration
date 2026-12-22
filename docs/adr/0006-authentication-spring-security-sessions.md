# 6. Authentication: Spring Security with server-side sessions

- Status: Accepted
- Date: 2026-12-04

## Context

ADR-0003 decides session-based authentication without an external identity provider. The developer has limited experience with authentication but recognises the building blocks of Spring Security (filter chain, authentication flow, CSRF, CORS, role-based access and method security) and can review code built from them. The MVP has a handful of users: gardeners and the kitchens of the customers.

An external identity provider (Keycloak) was first chosen and then dropped the same day, because the developer could not review it as well and the MVP does not yet need standard OIDC for native apps.

## Decision

Authentication and authorisation are built with Spring Security in the API, with server-side sessions.

- **Login:** a JSON login endpoint under `/api/v1/auth/` creates a session. Logout invalidates it. A `me` endpoint returns the current user and roles.
- **Session cookie:** `HttpOnly`, `Secure`, `SameSite=Lax`. Session id is changed on login (session fixation protection, Spring default).
- **CSRF:** enabled, with `CookieCsrfTokenRepository` so the SPA can send the token in a header.
- **CORS:** not configured in `stage` and `prod` (same origin). Only allowed for the local dev origin if needed.
- **Passwords:** hashed with a standard Spring `PasswordEncoder` (BCrypt or Argon2). Never stored or logged in plain text.
- **Users:** created by a user with the `ADMIN` role. No self-registration in the MVP.
- **Password reset:** done by an administrator in the MVP. Reset by e-mail is a later option. When no other administrator can reset an administrator's password, the operator gives them a temporary password with a one-off command on the server (`--recover-admin`, see `infra/README.md`, added 2026-12-09 for #85).
- **Roles:** `GARDENER`, `KITCHEN` and `ADMIN`. A user can hold several roles (e.g. `GARDENER` and `ADMIN`), and the permissions add up. Roles are enforced with `@PreAuthorize` on service methods. The filter chain is a second line: everything that is not public requires a login and at least one role, except `me` and choosing a password, which only require a login. Only user administration (`/api/v1/users`) also has a URL rule for its role (corrected 2026-12-22 with US-AU-04). Who may call each endpoint is the table in `AccessTable.java`, which is tested against the running API. Every user belongs to one organisation (ADR-0005), and access is scoped to it.
- **Brute force:** failed login attempts are limited (rate limiting or temporary lockout).
- **Session lifetime:** long enough that a PWA with queued offline weighings can send them when the connection returns. The timeout is 12 hours without requests (`server.servlet.session.timeout`, decided 2026-12-22 with US-OF-02), so a gardener who weighs through a working day without a connection is still logged in when it returns. If the session has ended anyway, the weighings stay on the device and are sent when the same user logs in again. Sessions are stored in memory in the MVP and can move to the database (Spring Session JDBC) if needed.
- **Opening without a connection (decided 2026-12-22 with US-OF-02):** when the API cannot be reached, the web app opens with the last gardener who was logged in on the device, so weighing works in the barn. The device keeps that user's id, name and roles, never the e-mail, a password, a session or a CSRF token, and forgets them at logout and when the server says that the session has ended. This opens pages only. The API still decides who may read and save, and it is asked as soon as it can be reached.
- **Sending for the right user (decided 2026-12-22 with US-OF-02):** the offline queue says who made each registration in the header `X-Registered-By`, on every weighing, correction and deletion it sends. After the checks of login, CSRF and URL, the API compares it with the logged-in user and answers 412 if they differ, before anything is read or saved. This closes the gap where another user logs in in the same browser while the queue sends. The value is only compared, never used as an identity: a registration is always saved for the session's user, so a false value can only have the sender's own request refused. A request without the header is not checked, so the queue's types and a test make sure that it always sends it. On 412 the queue stops, keeps everything on the device and sends it when the right user logs in.
- **Tests:** integration tests prove that unauthenticated requests are rejected, that requests without a CSRF token are rejected, and that a `KITCHEN` user cannot change prices, and that only an `ADMIN` can create users and assign roles.
- **Review:** the agent explains authentication-related code before it is approved.

## Alternatives considered

- **Keycloak (external identity provider, OIDC):** login pages, password reset and roles are ready-made, and native apps fit well. Dropped for the MVP because it adds a service to run and is harder for the developer to review. A candidate again when native apps are built.
- **Spring Authorization Server:** standard OIDC in our own code, but more setup than the MVP needs.
- **Self-issued JWTs from Spring Security:** no CSRF needed and native-friendly, but token storage in the browser, expiry, refresh and revocation must be handled by hand, which is easy to get wrong.
- **Hosted identity service (e.g. Auth0, AWS Cognito, Microsoft Entra):** cost per user, vendor lock-in and user data at a third party.

## Consequences

- No extra service to run. Authentication lives in code the developer can read and test.
- The project owns password storage, user administration and lockout. These are kept small and built from standard Spring Security components, not custom cryptography.
- Native apps will require a new authentication mechanism later. See ADR-0003.
