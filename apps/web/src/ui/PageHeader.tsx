import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Stalks } from './Stalks'

interface Props {
  title: string
  /** 2 on the settings pages, where the settings menu holds the page's h1. */
  level?: 1 | 2
  id?: string
  /** The day or week the page is about, written with the date helper. */
  context?: ReactNode
  /** At most two actions, so the header keeps its height. */
  actions?: ReactNode
  /**
   * The phone header: title on line 1, context on line 2, at most two icon buttons
   * (PageHeader in the design system, "På telefon").
   */
  phone?: boolean
}

/** The header at the top of every screen: stalks, the screen's name, its context and actions. */
export function PageHeader({ title, level = 1, id, context, actions, phone = false }: Props) {
  const Heading = level === 1 ? 'h1' : 'h2'
  const heading = useRef<HTMLHeadingElement>(null)
  const cut = useIsCut(heading)
  return (
    // A div, not a header: the top bar is the page's only banner landmark.
    <div className={phone ? 'hv-pagehead hv-pagehead-phone' : 'hv-pagehead'}>
      <Stalks />
      <div className="hv-pagehead-title">
        <Heading id={id} ref={heading} title={cut ? title : undefined}>
          {title}
        </Heading>
        {context}
      </div>
      {actions && <div className="hv-pagehead-actions">{actions}</div>}
    </div>
  )
}

/**
 * Whether the element's text is shortened with "…" because the header keeps one height. Then the
 * full title goes in the title attribute.
 */
function useIsCut(element: RefObject<HTMLElement | null>): boolean {
  const [cut, setCut] = useState(false)
  useLayoutEffect(() => {
    const node = element.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setCut(node.scrollWidth > node.clientWidth))
    observer.observe(node)
    return () => observer.disconnect()
  }, [element])
  return cut
}

/** "Uge 50" with "7–13. dec." muted next to it, for pages about a week. */
export function WeekContext({ week, dates }: { week: string; dates: string }) {
  return (
    <span className="hv-pagehead-context">
      <b className="app-pagehead-week">{week}</b>
      {dates}
    </span>
  )
}

/** "Tir. 8. dec." with the week as a small muted tag, for pages about one day. */
export function DayContext({ day, week }: { day: string; week: string }) {
  return (
    <>
      <span className="hv-pagehead-context">{day}</span>
      <span className="hv-week">{week}</span>
    </>
  )
}
