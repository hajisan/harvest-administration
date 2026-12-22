import { timeLabel } from '../weeks/dateText'

/** The time of a weighing, with «venter» under it while it is only on the device (SyncStatus). */
export function WeighingTime({ at, waiting = false }: { at: string; waiting?: boolean }) {
  return (
    <span className="app-weigh-time">
      <time dateTime={at}>{timeLabel(at)}</time>
      {waiting && <span className="app-weigh-waiting">venter</span>}
    </span>
  )
}
