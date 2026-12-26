import { createContext, useContext } from 'react'
import { deviceStore, type DeviceStore } from './deviceStore'

export const DeviceStoreContext = createContext<DeviceStore>(deviceStore)

/** What the app keeps on the device. Replaced in tests. */
export function useDeviceStore(): DeviceStore {
  return useContext(DeviceStoreContext)
}
