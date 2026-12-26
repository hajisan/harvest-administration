import type { ReactNode } from 'react'
import { Icon, type Glyph } from './Icon'
import { Stalks } from './Stalks'

interface Props {
  /** What is missing: "Ingen kunder endnu". */
  title: string
  /** What one can do now. */
  children?: ReactNode
  /** An icon in a round surface. Without one, the stalks stand over the title. */
  icon?: Glyph
  /** One action, if there is one. */
  action?: ReactNode
}

/** An empty page or list, or no access (EmptyState in the design system). */
export function EmptyState({ title, children, icon, action }: Props) {
  return (
    <div className="hv-empty">
      {icon ? (
        <span className="app-empty-icon">
          <Icon icon={icon} />
        </span>
      ) : (
        <Stalks />
      )}
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}
