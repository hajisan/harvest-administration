import type { CurrentUser } from '../auth/authApi'
import type { DeviceStore } from './deviceStore'

type LastUser = Pick<CurrentUser, 'id' | 'name' | 'roles'>

/**
 * Remembers who is logged in on the device, so the app opens in the barn without a connection
 * (US-OF-02). Only a gardener is remembered, because only Vejning works without one, and only by
 * id, name and roles: no e-mail, password or session. Anyone else, or nobody, clears it together
 * with the list Vejning kept.
 *
 * It opens the pages and nothing more. The server still decides who may read and save.
 */
export async function rememberUser(store: DeviceStore, user: CurrentUser | null): Promise<void> {
  try {
    if (user && user.roles.includes('GARDENER') && !user.mustChangePassword) {
      const last: LastUser = { id: user.id, name: user.name, roles: user.roles }
      await store.remember('user', last)
    } else await store.forget()
  } catch {
    // A device that cannot store has nothing to forget, and the app then needs a connection to open.
  }
}

/** The gardener who used the app last on this device, or null after a logout. */
export async function lastUser(store: DeviceStore): Promise<CurrentUser | null> {
  const last = await store.recall<LastUser>('user')
  return last ? { ...last, email: '', mustChangePassword: false } : null
}
