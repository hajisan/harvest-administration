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
  /** A short flash around the banner (hv-flash), e.g. when a new attempt fails the same way. */
  flash?: boolean
}

/** A message in the page about the whole screen or the chosen thing (Banner in the design system). */
export function Banner({ tone, icon, children, action, flash }: Props) {
  return (
    <div
      className={`hv-banner hv-banner-${tone}${action ? ' app-banner-with-action' : ''}${flash ? ' hv-flash' : ''}`}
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
 * refused (circle-x). The text says what did not happen and what to do now. `flash` makes a new
 * attempt that failed again visible (Banner in the design system).
 */
export function FailureBanner({
  offline,
  flash,
  children,
}: {
  offline: boolean
  flash?: boolean
  children: ReactNode
}) {
  return (
    <Banner tone="danger" icon={offline ? WifiOff : CircleX} flash={flash}>
      {children}
    </Banner>
  )
}
