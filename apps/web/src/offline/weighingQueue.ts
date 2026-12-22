import { SAVE_TIMEOUT_MS, type SaveResult } from '../api/attempt'
import type { CurrentUser } from '../auth/authApi'
import type { LineWeighed, TodaysHarvestApi } from '../todaysharvest/todaysHarvestApi'
import { newEntryKey } from '../weighing/entryKey'
import type { Weighing, WeighingsApi } from '../weighing/weighingsApi'
import type { DeviceStore } from './deviceStore'
import {
  sameValues,
  type QueuedWeighing,
  type Rejection,
  type Settled,
  type WeighedValues,
} from './queuedWeighing'

/** After this many failures in a row the gardener is told, so a weighing never waits unseen. */
export const MAX_SERVER_ERRORS = 5

/** The pauses between attempts while there is no connection or the server fails. */
const RETRY_MS = [5_000, 10_000, 20_000, 40_000, 60_000]

/**
 * Longer than one request can take, and taken again before each, so a turn never ends while a
 * weighing is sent. Short, because an app closed in the middle keeps its turn until it ends.
 */
const TURN_MS = SAVE_TIMEOUT_MS + 4_000
const OTHER_TAB_SENDS_MS = 2_000

/** Why nothing is sent although there is a connection. The gardener must do something about it. */
export type Halted = 'session-ended' | 'no-role' | 'temporary-password' | 'forbidden'

export interface QueueState {
  /** Whether the queue has been read from the device. Until then nothing is known about it. */
  loaded: boolean
  /** Every weighing on the device, also those of other users, in the order they were made. */
  entries: readonly QueuedWeighing[]
  /** Whether the server answered last time it was asked, and the device says it is online. */
  connected: boolean
  halted: Halted | null
}

/** A weighing as the page has it. The queue adds the time, and the key if the page made none. */
export type NewQueuedWeighing = Partial<Pick<QueuedWeighing, 'key'>> &
  Omit<
    QueuedWeighing,
    'key' | 'registeredAt' | 'attempted' | 'serverErrors' | 'edited' | 'rejection' | 'deleted'
  >

/** A request that must say who made what it sends, so it cannot be left out by mistake. */
type Made<F extends (...args: never[]) => unknown> = (
  ...args: Required<Parameters<F>>
) => ReturnType<F>

export interface QueueApis {
  currentUser(): Promise<CurrentUser | null | 'unreachable'>
  register: Made<WeighingsApi['register']>
  correct: Made<WeighingsApi['correct']>
  remove: Made<WeighingsApi['remove']>
  weighLine: Made<TodaysHarvestApi['weighLine']>
}

interface Options {
  store: DeviceStore
  apis: QueueApis
  /** Tells the other tabs that the queue has changed. */
  announce?(): void
  /** Replaced in tests. */
  now?(): number
  online?(): boolean
  schedule?(run: () => void, ms: number): () => void
}

/** How a round of sending ended, which decides when to try again. */
type Round = 'done' | 'no-connection' | 'server-failed' | 'other-tab-sends' | 'halted'

/** Whether the round goes on with the next weighing. */
type Next = 'next' | Exclude<Round, 'done'>

type Saved = { weighing: Weighing; line?: LineWeighed['line'] }

/**
 * The offline queue (US-OF-02). Every new weighing is stored on the device first and then sent,
 * oldest first and one at a time, with the key it got when it was made (US-OF-01).
 *
 * - Only the logged-in user's own weighings are sent. The server is asked who is logged in before
 *   each round, because the session cookie is shared by the tabs and can have changed.
 * - Only one tab sends at a time. The key would save a weighing once anyway, but is the safety net.
 * - A weighing leaves the device only when the server has answered that it has it.
 */
export function createWeighingQueue({
  store,
  apis,
  announce = () => {},
  now = Date.now,
  online = () => navigator.onLine,
  schedule = (run, ms) => {
    const timer = setTimeout(run, ms)
    return () => clearTimeout(timer)
  },
}: Options) {
  const tab = newEntryKey()
  const watchers = new Set<() => void>()
  const settledListeners = new Set<(settled: Settled) => void>()
  let state: QueueState = { loaded: false, entries: [], connected: online(), halted: null }
  let userId: string | null = null
  let running: Promise<void> | null = null
  let again = false
  let failures = 0
  let cancelRetry = () => {}

  function show(change: Partial<QueueState>) {
    const next = { ...state, ...change }
    if (
      next.connected === state.connected &&
      next.halted === state.halted &&
      next.loaded === state.loaded &&
      next.entries === state.entries
    )
      return
    state = next
    watchers.forEach((watcher) => watcher())
  }

  /** Reads the queue again. A weighing that has gone was sent by another tab. */
  async function refresh(): Promise<void> {
    let entries: QueuedWeighing[]
    try {
      entries = await store.list()
    } catch {
      // What is shown stays, so a failed read never looks as if everything is sent.
      return
    }
    const left = new Set(entries.map((entry) => entry.key))
    const gone = state.entries.filter((entry) => !left.has(entry.key) && !leaving.has(entry.key))
    const changed = entries.length > 0 || state.entries.length > 0
    show({ loaded: true, ...(changed ? { entries } : {}) })
    gone.forEach((entry) => settle({ key: entry.key }))
  }

  /** Weighings this tab takes off the queue itself, so `refresh` does not report them as well. */
  const leaving = new Set<string>()

  function settle(settled: Settled) {
    settledListeners.forEach((listener) => listener(settled))
  }

  async function update(
    key: string,
    change: (entry: QueuedWeighing) => QueuedWeighing | null,
  ): Promise<void> {
    let removed = false
    await store.update(key, (entry) => {
      const after = change(entry)
      removed = after === null
      return after
    })
    if (removed) leaving.add(key)
    await refresh()
    announce()
  }

  /**
   * A weighing has left the store. It leaves the state and is told about in the same step, so the
   * page never shows a list without it.
   */
  function left(settled: Settled) {
    leaving.add(settled.key)
    show({ entries: state.entries.filter((entry) => entry.key !== settled.key) })
    settle(settled)
    announce()
  }

  function isOwn(entry: QueuedWeighing) {
    return entry.owner.id === userId
  }

  /**
   * Makes the turn last through the next request. Another tab has it only if this one was stopped
   * for a while, and then the other goes on.
   */
  async function keepTurn(): Promise<void> {
    if (!(await store.takeTurn(tab, now(), TURN_MS))) throw new TurnLost()
  }

  /** Whether the logged-in user is still the one the server knows. Also renews the CSRF token. */
  async function confirmUser(): Promise<CurrentUser | Next> {
    const user = await orUnreachable(apis.currentUser())
    if (user === 'unreachable') {
      show({ connected: false })
      return 'no-connection'
    }
    show({ connected: true })
    if (!user || user.id !== userId) {
      show({ halted: 'session-ended' })
      return 'halted'
    }
    return user
  }

  async function round(): Promise<Round> {
    await refresh()
    if (!userId) return 'done'
    const waiting = state.entries.some((entry) => isOwn(entry) && !entry.rejection)
    if (!waiting && state.connected) return 'done'
    if (!online()) {
      show({ connected: false })
      return 'no-connection'
    }
    if (waiting && !(await store.takeTurn(tab, now(), TURN_MS))) return 'other-tab-sends'
    try {
      const user = await confirmUser()
      if (typeof user === 'string') return user as Round
      show({ halted: null })
      return await sendAll()
    } catch (error) {
      if (error instanceof TurnLost) return 'other-tab-sends'
      throw error
    } finally {
      if (waiting) await store.endTurn(tab)
    }
  }

  async function sendAll(): Promise<Round> {
    const failed = new Set<string>()
    for (;;) {
      const next = (await store.list()).find(
        (entry) => isOwn(entry) && !entry.rejection && !failed.has(entry.key),
      )
      if (!next) return failed.size > 0 ? 'server-failed' : 'done'
      const outcome = await send(next.key)
      if (outcome === 'server-failed') failed.add(next.key)
      else if (outcome !== 'next') return outcome
      else failures = 0
    }
  }

  async function send(key: string): Promise<Next> {
    let entry: QueuedWeighing | undefined
    let wasAttempted = false
    // Noted before it is sent: if the app is closed now, the server may have it.
    await store.update(key, (before) => {
      wasAttempted = before.attempted
      entry = { ...before, attempted: true }
      return entry
    })
    if (!entry) return 'next'
    const sent = entry

    let result = await post(sent)
    if (!result.ok && (result.reason === 'forbidden' || result.status === 401)) {
      // The CSRF token may have expired, and asking who is logged in gives a new one. Or it was sent
      // just before the user changed their password, which gave the session a new id (US-AU-05).
      await keepTurn()
      const user = await confirmUser()
      if (typeof user !== 'string') {
        result = await post(sent)
        if (!result.ok && result.reason === 'forbidden') {
          await update(key, (now) => ({ ...now, attempted: wasAttempted }))
          show({ halted: whyForbidden(user) })
          return 'halted'
        }
      } else {
        await update(key, (now) => ({ ...now, attempted: wasAttempted }))
        return user
      }
    }
    if (result.ok) return finish(key, result.value)

    const stopped = stoppedBy(result)
    if (stopped === 'halted') await update(key, (now) => ({ ...now, attempted: wasAttempted }))
    if (stopped) return stopped
    const rejection = rejectionOf(result)
    if (!rejection) return serverFailed(key, wasAttempted)
    await update(key, (now) => {
      // The server looks for the key before anything else but the figures, so it has not saved it.
      const attempted = rejection === 'invalid' && wasAttempted
      if (now.deleted && !attempted) return null
      const changedMeanwhile = !sameValues(now, sent) || now.orderLineId !== sent.orderLineId
      return {
        ...now,
        attempted,
        edited: attempted && now.edited,
        serverErrors: 0,
        rejection: changedMeanwhile ? undefined : rejection,
      }
    })
    return 'next'
  }

  async function post(entry: QueuedWeighing): Promise<SaveResult<Saved, string>> {
    const scale = {
      idempotencyKey: entry.key,
      registeredAt: entry.registeredAt,
      ...(entry.containerId
        ? { containerId: entry.containerId, containerCount: entry.containerCount }
        : {}),
      grossGrams: entry.grossGrams,
    }
    await keepTurn()
    if (entry.orderLineId)
      return orNoAnswer(apis.weighLine(entry.orderLineId, scale, entry.owner.id))
    return orNoAnswer(
      apis
        .register(
          {
            ...scale,
            cropId: entry.cropId,
            customerId: entry.customerId,
            weighedOn: entry.weighedOn,
          },
          entry.owner.id,
        )
        .then((result) => (result.ok ? { ok: true, value: { weighing: result.value } } : result)),
    )
  }

  /**
   * The server has the weighing. If it was changed or deleted on the device after it was sent, the
   * server is told so before the weighing leaves the device.
   */
  async function finish(key: string, saved: Saved): Promise<Next> {
    for (;;) {
      let entry: QueuedWeighing | undefined
      await store.update(key, (now) => {
        entry = now
        return now.deleted || now.edited ? now : null
      })
      if (!entry || !(entry.deleted || entry.edited)) {
        left({ key, ...saved })
        return 'next'
      }
      const latest = entry
      const { weighing } = saved
      const sendChange = async (): Promise<SaveResult<Weighing | null, string>> => {
        await keepTurn()
        return latest.deleted
          ? orNoAnswer(apis.remove(weighing.id, latest.owner.id))
          : orNoAnswer(apis.correct(weighing.id, valuesOf(latest), latest.owner.id))
      }
      let result = await sendChange()
      if (!result.ok && result.status === 401) {
        // As for a new weighing: perhaps only the session's id is new.
        await keepTurn()
        const user = await confirmUser()
        if (typeof user === 'string') return user
        result = await sendChange()
      }
      const gone = !result.ok && (result.reason === 'conflict' || result.reason === 'not-found')
      if (latest.deleted && (result.ok || gone)) {
        await store.update(key, () => null)
        left({ key })
        return 'next'
      }
      if (result.ok) {
        saved = { weighing: result.value as Weighing }
        await update(key, (now) => ({ ...now, edited: now.edited && !sameValues(now, latest) }))
        continue
      }
      const stopped = stoppedBy(result)
      if (stopped) return stopped
      // A 403 is the rule that a gardener corrects today's and yesterday's weighings: the same
      // session has just been allowed to save.
      if (result.reason !== 'forbidden' && !rejectionOf(result)) return serverFailed(key, true)
      await update(key, (now) => ({ ...now, rejection: 'change-refused', serverErrors: 0 }))
      return 'next'
    }
  }

  async function serverFailed(key: string, attempted: boolean): Promise<Next> {
    await update(key, (entry) => {
      const serverErrors = entry.serverErrors + 1
      return {
        ...entry,
        attempted,
        serverErrors,
        rejection: serverErrors >= MAX_SERVER_ERRORS ? 'server-error' : undefined,
      }
    })
    return 'server-failed'
  }

  /** The answers that say nothing about the weighing, so the whole queue waits. */
  function stoppedBy(result: { reason: string; status?: number }) {
    if (result.reason === 'session-ended') {
      show({ halted: 'session-ended' })
      return 'halted'
    }
    if (result.reason === 'unavailable' && isNoConnection(result.status)) {
      show({ connected: false })
      return 'no-connection'
    }
    return null
  }

  function sendNow(): Promise<void> {
    cancelRetry()
    if (running) {
      again = true
      return running
    }
    running = (async () => {
      let ended: Round
      do {
        again = false
        // A device that cannot read or store now may be able to later.
        ended = await round().catch(() => 'server-failed' as const)
      } while (again)
      running = null
      await refresh()
      planRetry(ended)
    })()
    return running
  }

  function planRetry(ended: Round) {
    cancelRetry()
    cancelRetry = () => {}
    if (ended === 'done') failures = 0
    // A halted queue goes on after a login, or when the gardener or the app asks for it.
    if (ended === 'done' || ended === 'halted' || !userId) return
    const wait =
      ended === 'other-tab-sends'
        ? OTHER_TAB_SENDS_MS
        : RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]
    cancelRetry = schedule(() => void sendNow(), wait)
  }

  return {
    state: () => state,

    /** Called when the state changes, e.g. by `useSyncExternalStore`. Answers how to stop. */
    subscribe(watcher: () => void): () => void {
      watchers.add(watcher)
      return () => watchers.delete(watcher)
    },

    /** Called when a weighing has left the queue because the server has it or has deleted it. */
    onSettled(listener: (settled: Settled) => void): () => void {
      settledListeners.add(listener)
      return () => settledListeners.delete(listener)
    },

    /** Who is logged in in the app, or null. A login sends what the user has waiting. */
    setUser(id: string | null) {
      if (id === userId) return
      userId = id
      failures = 0
      show({ halted: null })
      if (id) void sendNow()
      else cancelRetry()
    },

    /** Stores a new weighing and sends it when it can. Rejects if the device could not store it. */
    async add(weighing: NewQueuedWeighing): Promise<void> {
      await store.add({
        ...weighing,
        key: weighing.key ?? newEntryKey(),
        registeredAt: new Date(now()).toISOString(),
        attempted: false,
        serverErrors: 0,
      })
      await refresh()
      announce()
      void sendNow()
    },

    /** Changes a weighing on the device, which also lets a rejected one be sent again. */
    async change(
      key: string,
      values: WeighedValues & Pick<QueuedWeighing, 'tareGramsEach'>,
    ): Promise<void> {
      await update(key, (entry) => ({
        ...entry,
        ...valuesOf(values),
        tareGramsEach: values.tareGramsEach,
        edited: entry.attempted,
        deleted: undefined,
        ...waitingAgain,
      }))
      void sendNow()
    },

    /**
     * Deletes a weighing on the device, and on the server too if it may have it. Answers how to
     * undo it, or null when the server is involved.
     */
    async remove(key: string): Promise<(() => Promise<void>) | null> {
      let deleted: QueuedWeighing | undefined
      await update(key, (entry) => {
        if (entry.attempted) return { ...entry, deleted: true, ...waitingAgain }
        deleted = entry
        return null
      })
      const removed = deleted
      if (!removed) {
        void sendNow()
        return null
      }
      return async () => {
        leaving.delete(key)
        await store.add(removed)
        await refresh()
        announce()
        void sendNow()
      }
    },

    /** Sends a weighing again that the server failed on. */
    async sendAgain(key: string): Promise<void> {
      await update(key, (entry) => ({ ...entry, ...waitingAgain }))
      void sendNow()
    },

    /** Saves a weighing whose order line is gone or closed as one without an order. */
    async weighWithoutOrder(key: string): Promise<void> {
      await update(key, (entry) => ({ ...entry, orderLineId: undefined, ...waitingAgain }))
      void sendNow()
    },

    /** Takes a change the server refused off the device. The server keeps what it has. */
    async discard(key: string): Promise<void> {
      await store.update(key, () => null)
      left({ key })
    },

    /** A page could not reach the server, so the queue asks until it answers again. */
    noteUnreachable() {
      if (!state.connected) return
      show({ connected: false })
      planRetry('no-connection')
    },

    /** A page was told that the session has ended, so the user is asked to log in again. */
    noteSessionEnded() {
      cancelRetry()
      show({ halted: 'session-ended' })
    },

    /** The device's own word on the network, from the browser's `online` and `offline` events. */
    networkChanged() {
      if (online()) {
        failures = 0
        // Not connected until the server has answered.
        void sendNow()
      } else show({ connected: false })
    },

    refresh,
    sendNow,

    /** The app is closed or put away: another tab, or the app opened again, may send at once. */
    async leave(): Promise<void> {
      cancelRetry()
      await store.endTurn(tab).catch(() => {})
    },
  }
}

export type WeighingQueue = ReturnType<typeof createWeighingQueue>

/** Another tab has taken the turn to send. */
class TurnLost extends Error {}

const waitingAgain = { rejection: undefined, serverErrors: 0 } as const

function valuesOf(values: WeighedValues): WeighedValues {
  return {
    cropId: values.cropId,
    customerId: values.customerId,
    containerId: values.containerId,
    containerCount: values.containerCount,
    grossGrams: values.grossGrams,
  }
}

/** No answer at all, or an answer from the proxy that the API cannot be reached. */
function isNoConnection(status: number | undefined): boolean {
  return status === undefined || (status >= 502 && status <= 504)
}

function rejectionOf(result: { reason: string; status?: number }): Rejection | null {
  if (result.status === 422) return 'too-old'
  switch (result.reason) {
    case 'invalid':
    case 'not-found':
    case 'archived':
    case 'line-changed':
    case 'line-weighed':
      return result.reason
    case 'conflict':
      return 'change-refused'
    default:
      return null
  }
}

function whyForbidden(user: CurrentUser): Halted {
  if (user.mustChangePassword) return 'temporary-password'
  return user.roles.includes('GARDENER') ? 'forbidden' : 'no-role'
}

/** A silent server counts as no connection, so a request that hangs never stops the queue. */
function within<T>(promise: Promise<T>, otherwise: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(otherwise), SAVE_TIMEOUT_MS)
  })
  return Promise.race([promise.catch(() => otherwise), timeout]).finally(() => clearTimeout(timer))
}

function orUnreachable(user: ReturnType<QueueApis['currentUser']>) {
  return within(user, 'unreachable' as const)
}

function orNoAnswer<T>(result: Promise<SaveResult<T, string>>): Promise<SaveResult<T, string>> {
  return within(result, { ok: false, reason: 'unavailable' })
}
