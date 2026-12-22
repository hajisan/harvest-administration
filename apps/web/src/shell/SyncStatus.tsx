import { Check, Clock, WifiOff } from 'lucide-react'
import { Icon } from '../ui/Icon'
import { syncLabel, syncText } from '../weighing/queuedText'

interface Props {
  connected: boolean
  /** How many of the user's weighings are on the device and not on the server. */
  waiting: number
  isPhone: boolean
  /** Sends what waits now. */
  onSelect(): void
}

/**
 * The pill in the top bar that tells whether everything is sent (SyncStatus in the design system):
 * vanilla without a connection, discreet with one, and always an icon and a word.
 */
export function SyncStatus({ connected, waiting, isPhone, onSelect }: Props) {
  return (
    <button
      type="button"
      className={`hv-sync ${connected ? 'hv-sync-online' : 'hv-sync-offline'}`}
      aria-label={syncLabel(connected, waiting)}
      onClick={onSelect}
    >
      <Icon icon={connected ? (waiting > 0 ? Clock : Check) : WifiOff} />
      {syncText(connected, waiting, isPhone)}
    </button>
  )
}
