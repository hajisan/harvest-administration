import { CircleX, WifiOff } from 'lucide-react'
import type { ReactNode } from 'react'
import { Icon, type Glyph } from './Icon'

interface Props {
  tone: 'info' | 'ok' | 'warn' | 'danger'
  /** Every banner has an icon, so the message is never told by colour alone. */
  icon: Glyph
  children: ReactNode
  /** A button that does something about it, e.g. «Sæt pris» on «3 vejninger mangler pris». */
  action?: ReactNode
}

/** A message in the page about the whole screen or the chosen thing (Banner in the design system). */
export function Banner({ tone, icon, children, action }: Props) {
  return (
    <div
      className={`hv-banner hv-banner-${tone}${action ? ' app-banner-with-action' : ''}`}
      role={tone === 'danger' ? 'alert' : 'status'}
    >
      <Icon icon={icon} />
      <span className={action ? 'app-banner-text' : undefined}>{children}</span>
      {action}
    </div>
  )
}

/**
 * A failure that is not tied to one field: no connection (wifi-off) or anything else the server
 * refused (circle-x). The text says what did not happen and what to do now.
 */
export function FailureBanner({ offline, children }: { offline: boolean; children: ReactNode }) {
  return (
    <Banner tone="danger" icon={offline ? WifiOff : CircleX}>
      {children}
    </Banner>
  )
}
