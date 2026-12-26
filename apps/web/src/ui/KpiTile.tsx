import type { ReactNode } from 'react'

/** The colour fields of the design system. At most one of each colour in a row. */
export type KpiTone = 'neutral' | 'primary' | 'secondary' | 'dark' | 'warn'

interface Props {
  tone?: KpiTone
  /** What the figure is: "I alt", or a customer's tag. */
  label: ReactNode
  /** The figure with its unit: "1.480,00 kr.". */
  value: string
  sub?: ReactNode
}

/** A key figure for the chosen period in Overblik (KpiTile in the design system). */
export function KpiTile({ tone = 'neutral', label, value, sub }: Props) {
  return (
    <div className={tone === 'neutral' ? 'hv-kpi' : `hv-kpi hv-kpi-${tone}`}>
      <span className="hv-kpi-label">{label}</span>
      <span className="hv-kpi-value">{value}</span>
      {sub && <span className="hv-kpi-sub">{sub}</span>}
    </div>
  )
}
