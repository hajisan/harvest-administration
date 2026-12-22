/**
 * Why a request failed, for every endpoint. `session-ended` means the API answered 401: the session
 * timed out or an administrator ended it, so the user must log in again. A 409 means something
 * different per request, so each caller names it.
 */
export type CommonFailure = 'invalid' | 'not-found' | 'forbidden' | 'session-ended' | 'unavailable'

export type ApiResult<T, F extends string> = { ok: true; value: T } | { ok: false; reason: F }

function commonFailure(status: number): CommonFailure {
  if (status === 401) return 'session-ended'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not-found'
  if (status === 400) return 'invalid'
  return 'unavailable'
}

/**
 * How long a save waits for the answer before it counts as no connection. On a flaky mobile
 * connection a request can otherwise hang for minutes while the entry is locked. Only for saves that
 * are safe to send again: a new entry with its key (US-OF-01), or a change that sends every value, so
 * sending it again changes nothing more.
 */
export const SAVE_TIMEOUT_MS = 8_000

/**
 * Runs an openapi-fetch request and turns its answer, or a network error or a timeout, into a
 * result.
 */
export async function attempt<T, C extends string = never>(
  request: () => Promise<{ data?: T; response: Response }>,
  conflict?: C,
): Promise<ApiResult<T, CommonFailure | C>> {
  try {
    const { data, response } = await request()
    if (data !== undefined) return { ok: true, value: data }
    if (response.status === 409 && conflict) return { ok: false, reason: conflict }
    return { ok: false, reason: commonFailure(response.status) }
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}
