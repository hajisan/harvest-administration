import { createContext, useContext, useSyncExternalStore } from 'react'
import { useAuth } from '../auth/AuthContext'
import type { QueuedWeighing } from './queuedWeighing'
import type { QueueState, WeighingQueue } from './weighingQueue'

export const QueueContext = createContext<WeighingQueue | null>(null)

/** The device's offline queue (US-OF-02). */
export function useWeighingQueue(): WeighingQueue {
  const queue = useContext(QueueContext)
  if (!queue) throw new Error('useWeighingQueue must be used inside WeighingQueueProvider')
  return queue
}

export interface OwnQueue extends QueueState {
  /** The logged-in user's own weighings on the device: waiting, rejected or being deleted. */
  own: readonly QueuedWeighing[]
  /** Other users' weighings on the same device, which this user cannot send. */
  ofOthers: readonly QueuedWeighing[]
}

export function useQueueState(): OwnQueue {
  const queue = useWeighingQueue()
  const { user } = useAuth()
  const state = useSyncExternalStore(queue.subscribe, queue.state)
  return {
    ...state,
    own: state.entries.filter((entry) => entry.owner.id === user?.id),
    ofOthers: state.entries.filter((entry) => entry.owner.id !== user?.id),
  }
}
