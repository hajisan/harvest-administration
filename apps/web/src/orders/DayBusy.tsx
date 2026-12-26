import { Busy } from '../ui/Busy'
import { busyPercent, isBusy } from './orderModel'
import { toHarvestSentence } from './orderText'

/**
 * How busy a day is for the gardeners, for both kitchens together (US-BE-02 AC3): "8 at høste" in
 * the week grid's column head, or only the number on a phone's day card.
 */
export function DayBusy({ toHarvest, short = false }: { toHarvest: number; short?: boolean }) {
  const busy = isBusy(toHarvest)
  return (
    <Busy label={toHarvestSentence(toHarvest, busy)} percent={busyPercent(toHarvest)} busy={busy}>
      {short ? toHarvest : `${toHarvest} at høste`}
    </Busy>
  )
}
