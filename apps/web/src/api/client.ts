import createClient, { type ClientOptions, type Middleware } from 'openapi-fetch'
import type { paths } from './schema'

const CSRF_COOKIE = 'XSRF-TOKEN'
const CSRF_HEADER = 'X-XSRF-TOKEN'
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Sends the CSRF token on every state-changing request (ADR-0006). The API sets the token in a
 * cookie that JavaScript may read, and only accepts a POST, PUT, PATCH or DELETE when the same
 * value comes back in a header. Another site cannot read the cookie, so it cannot forge requests.
 */
export const csrfMiddleware: Middleware = {
  onRequest({ request }) {
    if (SAFE_METHODS.has(request.method)) return undefined
    const token = readCookie(CSRF_COOKIE)
    if (token) request.headers.set(CSRF_HEADER, token)
    return request
  },
}

function readCookie(name: string): string | undefined {
  const prefix = `${name}=`
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith(prefix))
  return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : undefined
}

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

  client.use(csrfMiddleware)
  return client
}

/** The client the app uses. Its types are generated from `apps/api/openapi.json`. */
export const apiClient = createApiClient<paths>()
