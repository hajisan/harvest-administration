import createClient, { type ClientOptions } from 'openapi-fetch'
import type { paths } from './schema'

/**
 * Creates a typed client for the API's OpenAPI contract (ADR-0003).
 *
 * Requests go to the origin the web app was loaded from, never a configured host: the reverse
 * proxy (and the Vite dev server locally) routes `/api` to the backend. The origin is set
 * explicitly because `Request` outside a browser cannot resolve relative URLs. Cookies are always
 * sent, because login is session-based (ADR-0006).
 */
export function createApiClient<Paths extends object>(options: Pick<ClientOptions, 'fetch'> = {}) {
  const client = createClient<Paths>({
    ...options,
    baseUrl: window.location.origin,
    credentials: 'include',
  })

  // US-AU-01: register a middleware here that reads the CSRF token cookie and sends it in a
  // header on state-changing requests (ADR-0006), e.g. client.use(csrfMiddleware).

  return client
}

/** The client the app uses. Its types are generated from `apps/api/openapi.json`. */
export const apiClient = createApiClient<paths>()
