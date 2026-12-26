import type { ReactNode } from 'react'

interface Props {
  /** The whole sentence for screen readers: "8 afgrøder at høste for begge køkkener". */
  label: string
  /** The bar's width in percent. */
  percent: number
  /** A busy day: the bar is `warning`. */
  busy: boolean
  /** The number by the bar, always shown: "8 at høste", or "8" on a phone's day card. */
  children: ReactNode
}

/**
 * How busy the gardeners are on a day (Busy in the design system's Progress): a bar and the number
 * next to it. The bar alone is never enough, and the page explains the number at the bottom.
 */
export function Busy({ label, percent, busy, children }: Props) {
  return (
    <span className="hv-busy" role="img" aria-label={label}>
      <span className="hv-busy-track">
        <span
          className="hv-busy-bar"
          data-busy={busy || undefined}
          style={{ width: `${percent}%` }}
        />
      </span>
      {children}
    </span>
  )
}
