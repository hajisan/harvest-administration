import { useEffect, useState, type ReactNode } from 'react'
import { authApi as defaultAuthApi, type AuthApi } from '../auth/authApi'
import { useAuth } from '../auth/AuthContext'
import {
  todaysHarvestApi as defaultTodaysHarvestApi,
  type TodaysHarvestApi,
} from '../todaysharvest/todaysHarvestApi'
import { weighingsApi as defaultWeighingsApi, type WeighingsApi } from '../weighing/weighingsApi'
import { deviceStore, type DeviceStore } from './deviceStore'
import { QueueContext } from './QueueContext'
import { createTabLink } from './tabLink'
import { createWeighingQueue } from './weighingQueue'

interface Props {
  children: ReactNode
  /** Replaced in tests. */
  authApi?: AuthApi
  weighingsApi?: WeighingsApi
  todaysHarvestApi?: TodaysHarvestApi
  store?: DeviceStore
}

/**
 * Owns the offline queue above every page, so weighings are sent whichever page is open
 * (US-OF-02). They are sent when they are made, when the connection returns, when the app is opened
 * or shown again and after a login. iOS has no background sync, so nothing is sent while the app is
 * closed.
 */
export function WeighingQueueProvider({
  children,
  authApi = defaultAuthApi,
  weighingsApi = defaultWeighingsApi,
  todaysHarvestApi = defaultTodaysHarvestApi,
  store = deviceStore,
}: Props) {
  const { user } = useAuth()
  const [{ queue, tabs }] = useState(() => {
    const link = createTabLink()
    const created = createWeighingQueue({
      store,
      apis: {
        currentUser: authApi.currentUser,
        register: weighingsApi.register,
        correct: weighingsApi.correct,
        remove: weighingsApi.remove,
        weighLine: todaysHarvestApi.weighLine,
      },
      announce: link.announce,
    })
    return { queue: created, tabs: link }
  })

  useEffect(() => {
    const onNetwork = () => queue.networkChanged()
    const onShown = () => {
      if (document.visibilityState === 'visible') void queue.sendNow()
    }
    const onLeave = () => void queue.leave()
    const stopListening = tabs.listen(() => void queue.refresh())
    window.addEventListener('online', onNetwork)
    window.addEventListener('offline', onNetwork)
    window.addEventListener('pageshow', onShown)
    window.addEventListener('pagehide', onLeave)
    document.addEventListener('visibilitychange', onShown)
    void queue.refresh()
    return () => {
      stopListening()
      window.removeEventListener('online', onNetwork)
      window.removeEventListener('offline', onNetwork)
      window.removeEventListener('pageshow', onShown)
      window.removeEventListener('pagehide', onLeave)
      document.removeEventListener('visibilitychange', onShown)
      void queue.leave()
    }
  }, [queue, tabs])

  const userId = user?.id ?? null
  useEffect(() => queue.setUser(userId), [queue, userId])

  // Asks the browser not to clear the app's storage when the device runs low. Only over HTTPS, and
  // the browser decides. The queue works without it.
  useEffect(() => {
    let asked = false
    return queue.subscribe(() => {
      if (asked || queue.state().entries.length === 0) return
      asked = true
      void navigator.storage?.persist?.().catch(() => false)
    })
  }, [queue])

  return <QueueContext value={queue}>{children}</QueueContext>
}
