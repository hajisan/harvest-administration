import type { Container } from '../containers/containersApi'
import type { Crop } from '../crops/cropsApi'
import type { Customer } from '../customers/customersApi'
import type { ToWeighLine } from '../todaysharvest/todaysHarvestApi'
import type { Weighing } from '../weighing/weighingsApi'
import type { DeviceStore } from './deviceStore'

/** What Vejning last showed, so it opens without a connection (US-OF-02). */
export interface VejningSnapshot {
  crops: Crop[]
  customers: Customer[]
  containers: Container[]
  weighed: Weighing[]
  toWeigh: ToWeighLine[]
}

type Stored = VejningSnapshot & { userId: string; day: string }

/** Keeps the list on the device, without prices and amounts. */
export async function rememberVejning(
  store: DeviceStore,
  userId: string,
  day: string,
  shown: VejningSnapshot,
): Promise<void> {
  const stored: Stored = { ...shown, weighed: shown.weighed.map(withoutPrice), userId, day }
  // A device that cannot store opens Vejning with a connection only.
  await store.remember('vejning', stored).catch(() => {})
}

/**
 * The list as the user last saw it. On a new day only the crops, customers and containers are left,
 * because the lines and the weighings were yesterday's.
 */
export async function recallVejning(
  store: DeviceStore,
  userId: string,
  day: string,
): Promise<VejningSnapshot | null> {
  const stored = await store.recall<Stored>('vejning')
  if (!stored || stored.userId !== userId) return null
  return stored.day === day ? stored : { ...stored, weighed: [], toWeigh: [] }
}

function withoutPrice(weighing: Weighing): Weighing {
  return { ...weighing, pricePerKg: undefined, amount: 0 }
}
