import { createContext, useContext } from 'react'

/** What is typed on a line but not saved: the choices, the digits and the entry's key. */
export interface WeighingDraft {
  containerId: string
  count: number
  digits: string
  cropId: string
  customerId: string
  idempotencyKey: string
}

/**
 * Typed weighings that are not saved, by what they are typed on: `line:<id>`, `weighed:<id>` ... In
 * memory only, so they survive another line, another page and a new login, but not a reload.
 */
export interface Drafts {
  get(on: string): WeighingDraft | undefined
  /** Keeps what is typed, or forgets it when it is null. */
  set(on: string, draft: WeighingDraft | null): void
  /** What it was typed on has become something else, e.g. a waiting weighing that is now saved. */
  move(from: string, to: string): void
}

export const DraftsContext = createContext<Drafts | null>(null)

export function useDrafts(): Drafts {
  const drafts = useContext(DraftsContext)
  if (!drafts) throw new Error('useDrafts must be used inside DraftsProvider')
  return drafts
}
