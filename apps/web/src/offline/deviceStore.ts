import type { QueuedWeighing } from './queuedWeighing'

const DATABASE = 'hoest'
/** Queued weighings by a running number, which is the order they were made in. */
const WEIGHINGS = 'weighings'
/** Single values by name: whose turn it is to send, and what the pages need without a connection. */
const DEVICE = 'device'
const TURN = 'turn'

/** The last gardener on the device, and what Vejning last showed. */
export type Remembered = 'user' | 'vejning'

type Stored = QueuedWeighing & { seq?: number }

interface Turn {
  tab: string
  until: number
}

/** The answer of one IndexedDB request. */
function answerOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function open(factory: IDBFactory): Promise<IDBDatabase> {
  const request = factory.open(DATABASE, 1)
  request.onupgradeneeded = () => {
    const weighings = request.result.createObjectStore(WEIGHINGS, {
      keyPath: 'seq',
      autoIncrement: true,
    })
    weighings.createIndex('key', 'key', { unique: true })
    request.result.createObjectStore(DEVICE)
  }
  return answerOf(request)
}

/**
 * What the app keeps on the device in IndexedDB, the browser's own database (US-OF-02): the queue of
 * weighings the server does not have yet. A transaction is done in full or not at all, so a
 * weighing is never half stored, and it outlives the app and a restart. It works over plain HTTP
 * too, unlike service workers and Web Locks.
 *
 * Writing rejects when the device cannot store. Without IndexedDB there is nothing to read.
 */
export function createDeviceStore(factory: IDBFactory | undefined = globalThis.indexedDB) {
  let opened: Promise<IDBDatabase> | null = null

  function database(): Promise<IDBDatabase> {
    if (!factory) return Promise.reject(new Error('This device has no IndexedDB'))
    if (!opened) {
      const opening = open(factory)
      opened = opening
      opening.then(
        (database) => {
          const forget = () => {
            if (opened === opening) opened = null
          }
          database.onclose = forget
          // A newer version of the app in another tab must be able to upgrade.
          database.onversionchange = () => {
            database.close()
            forget()
          }
        },
        () => {
          if (opened === opening) opened = null
        },
      )
    }
    return opened
  }

  async function transact<T>(
    mode: IDBTransactionMode,
    work: (weighings: IDBObjectStore, device: IDBObjectStore) => Promise<T>,
  ): Promise<T> {
    const start = async () =>
      (await database()).transaction([WEIGHINGS, DEVICE], mode, {
        // «Gemt» is only said when it is on the disk, not in a buffer.
        durability: mode === 'readwrite' ? 'strict' : 'default',
      })
    let transaction: IDBTransaction
    try {
      transaction = await start()
    } catch {
      // iOS can close the database while the app is in the background. Opening it again helps.
      opened = null
      transaction = await start()
    }
    const finished = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB aborted'))
    })
    try {
      const result = await work(transaction.objectStore(WEIGHINGS), transaction.objectStore(DEVICE))
      await finished
      return result
    } catch (error) {
      finished.catch(() => {})
      try {
        transaction.abort()
      } catch {
        // It had ended already.
      }
      throw error
    }
  }

  return {
    async add(entry: QueuedWeighing): Promise<void> {
      await transact('readwrite', (weighings) => answerOf(weighings.add(entry)))
    },

    /** Every weighing on the device, whoever made it, in the order they were made. */
    async list(): Promise<QueuedWeighing[]> {
      if (!factory) return []
      return transact('readonly', (weighings) =>
        answerOf(weighings.getAll() as IDBRequest<Stored[]>),
      )
    },

    /**
     * Reads a weighing and stores what `change` makes of it, or takes it off the queue when that is
     * null, in one transaction, so another tab or the sending cannot come in between. Answers the
     * weighing as it was before, or undefined when it is not there.
     */
    update(
      key: string,
      change: (entry: QueuedWeighing) => QueuedWeighing | null,
    ): Promise<QueuedWeighing | undefined> {
      return transact('readwrite', async (weighings) => {
        const before = await answerOf(
          weighings.index('key').get(key) as IDBRequest<Stored | undefined>,
        )
        if (!before) return undefined
        const after = change(before)
        if (after === null) await answerOf(weighings.delete(before.seq as number))
        else if (after !== before) await answerOf(weighings.put({ ...after, seq: before.seq }))
        return before
      })
    },

    /** Keeps one value by name, e.g. the list Vejning opens with without a connection. */
    async remember(name: Remembered, value: unknown): Promise<void> {
      await transact('readwrite', (_, device) => answerOf(device.put(value, name)))
    },

    /** The value kept by name, or undefined when there is none or it cannot be read. */
    async recall<T>(name: Remembered): Promise<T | undefined> {
      try {
        return await transact('readonly', (_, device) =>
          answerOf(device.get(name) as IDBRequest<T | undefined>),
        )
      } catch {
        return undefined
      }
    },

    /** Removes who was logged in and what they saw. The queue stays. */
    async forget(): Promise<void> {
      await transact('readwrite', async (_, device) => {
        await answerOf(device.delete('user' satisfies Remembered))
        await answerOf(device.delete('vejning' satisfies Remembered))
      })
    },

    /**
     * Whether the tab may send the queue now. The turn is kept in the database the tabs share and
     * ends by itself, so a tab that iOS stops in the middle does not hold the queue forever. Taking
     * it again makes it last longer. Web Locks would do the same, but only over HTTPS.
     */
    takeTurn(tab: string, now: number, lastsMs: number): Promise<boolean> {
      return transact('readwrite', async (_, device) => {
        const turn = await answerOf(device.get(TURN) as IDBRequest<Turn | undefined>)
        if (turn && turn.tab !== tab && turn.until > now) return false
        await answerOf(device.put({ tab, until: now + lastsMs } satisfies Turn, TURN))
        return true
      })
    },

    endTurn(tab: string): Promise<void> {
      return transact('readwrite', async (_, device) => {
        const turn = await answerOf(device.get(TURN) as IDBRequest<Turn | undefined>)
        if (turn?.tab === tab) await answerOf(device.delete(TURN))
      })
    },
  }
}

export type DeviceStore = ReturnType<typeof createDeviceStore>

/** The store the app uses. */
export const deviceStore = createDeviceStore()
