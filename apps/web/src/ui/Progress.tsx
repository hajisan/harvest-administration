import type { ReactNode } from 'react'

interface Props {
  /** What is counted, for screen readers: "Høstet i dag". */
  label: string
  done: number
  total: number
  /** The words by the bar, always shown: "5 af 9 høstet". The bar alone is never enough. */
  children: ReactNode
}

/**
 * How far the day's harvest has come (Progress in the design system): what is done in `primary`,
 * the rest empty, and the numbers in words next to the bar.
 */
export function Progress({ label, done, total, children }: Props) {
  const percent = total === 0 ? 0 : Math.round((done / total) * 100)
  return (
    <div className="hv-progress">
      {children}
      <div
        className="hv-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <div className="hv-progress-bar" style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
