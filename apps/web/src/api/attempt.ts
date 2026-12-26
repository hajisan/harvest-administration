/**
 * Why a request failed, for every endpoint. `session-ended` means the API answered 401: the session
 * timed out or an administrator ended it, so the user must log in again. It also means 412: another
 * user has logged in than the one who made what is sent (US-OF-02). A 409 means something
 * different per request, so each caller names it.
 */
export type CommonFailure = 'invalid' | 'not-found' | 'forbidden' | 'session-ended' | 'unavailable'

export type ApiResult<T, F extends string> = { ok: true; value: T } | { ok: false; reason: F }

function commonFailure(status: number): CommonFailure {
  if (status === 401 || status === 412) return 'session-ended'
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

/**
 * A save the offline queue may send again (US-OF-02). `status` is what the server answered, so the
 * queue can tell a server that failed (500) from one that cannot be reached. It is missing when
 * there was no answer.
 */
export type SaveResult<T, F extends string> =
  { ok: true; value: T } | { ok: false; reason: F; status?: number }

/**
 * Says who made what is sent, so the server refuses it if another user is logged in by then (412).
 * It is only compared: the session decides who it is saved for.
 */
export function madeBy(userId: string | undefined) {
  return userId ? { header: { 'X-Registered-By': userId } } : {}
}

/** As `attempt`, for a save the offline queue may send again. */
export async function attemptSave<T, C extends string = never>(
  request: () => Promise<{ data?: T; response: Response }>,
  conflict?: C,
): Promise<SaveResult<T, CommonFailure | C>> {
  let status: number | undefined
  const result = await attempt(async () => {
    const answer = await request()
    status = answer.response.status
    return answer
  }, conflict)
  return result.ok ? result : { ...result, status }
}
