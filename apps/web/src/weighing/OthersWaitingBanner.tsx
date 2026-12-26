import { Clock } from 'lucide-react'
import { Banner } from '../ui/Banner'
import { ofOthersSentWhen, ofOthersTitle } from './queuedText'

/** How many weighings are written out. The rest are only counted. */
const MOST_SHOWN = 3

interface Props {
  /** The gardener who made the weighings. */
  name: string
  count: number
  /** What each weighing is, the newest first, or null when a crop or customer is not known here. */
  lines: string[] | null
}

/**
 * Another gardener's weighings on the same device. They are written out, so the one who is logged in
 * can see what is weighed already and does not weigh it again (US-OF-02).
 */
export function OthersWaitingBanner({ name, count, lines }: Props) {
  const title = ofOthersTitle(name, count)
  const sentWhen = ofOthersSentWhen(name, count)
  if (!lines || count === 1) {
    return (
      <Banner tone="warn" icon={Clock}>
        {lines ? `${title}: ${lines[0]}` : title}. {sentWhen}
      </Banner>
    )
  }
  return (
    <Banner tone="warn" icon={Clock}>
      <b>{title}.</b> {sentWhen}
      {lines.slice(0, MOST_SHOWN).map((line, index) => (
        <span key={index} className="app-banner-line">
          {line}
        </span>
      ))}
      {count > MOST_SHOWN && (
        <span className="app-banner-line">{`og ${count - MOST_SHOWN} mere`}</span>
      )}
    </Banner>
  )
}
