import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useIsPhone } from '../shell/useIsPhone'
import { Stalks } from './Stalks'
import { fitTitle, FULL_TITLE, type TitleFit, type TitleMeasure } from './titleFit'

interface Props {
  title: string
  /** 2 on the settings pages, where the settings menu holds the page's h1. */
  level?: 1 | 2
  id?: string
  /** The day or week the page is about, written with the date helper. Empty on a phone without it. */
  context?: ReactNode
  /** At most two actions, so the header keeps its height. Icon buttons on a phone. */
  actions?: ReactNode
  /**
   * Choices and filters, e.g. the year in Sæsoner. In the title part on an iPad, in the row under
   * the header on a phone.
   */
  controls?: ReactNode
}

/**
 * The header at the top of every screen: stalks, the screen's name, its context and actions
 * (PageHeader in the design system). On a phone the title is on line 1 and the context on line 2,
 * so the header has the same height on every screen ("På telefon").
 */
export function PageHeader({ title, level = 1, id, context, actions, controls }: Props) {
  const isPhone = useIsPhone()
  const Heading = level === 1 ? 'h1' : 'h2'
  const heading = useRef<HTMLHeadingElement>(null)
  const cut = useIsCut(heading, !isPhone)
  const fit = useFittedTitle(heading, isPhone, Boolean(actions))
  const actionsBelow = Boolean(actions) && fit.actionsBelow

  if (!isPhone) {
    return (
      // A div, not a header: the top bar is the page's only banner landmark.
      <div className="hv-pagehead">
        <Stalks />
        <div className="hv-pagehead-title">
          <Heading id={id} ref={heading} title={cut ? title : undefined}>
            {title}
          </Heading>
          {context}
          {controls}
        </div>
        {actions && <div className="hv-pagehead-actions">{actions}</div>}
      </div>
    )
  }

  const row = controls || (actions && actionsBelow)
  return (
    <>
      <div className="hv-pagehead hv-pagehead-phone">
        <Stalks />
        <div className="hv-pagehead-title">
          <Heading id={id} ref={heading} style={{ fontSize: `${fit.size}px` }}>
            {title}
          </Heading>
          {/* An empty context line keeps the header as high as on every other screen. */}
          {context ?? <span className="hv-pagehead-context" />}
        </div>
        {actions && !actionsBelow && <div className="hv-pagehead-actions">{actions}</div>}
      </div>
      {row && (
        <div className="app-pagehead-row">
          {controls}
          {actionsBelow && actions}
        </div>
      )}
    </>
  )
}

function sameFit(a: TitleFit, b: TitleFit): boolean {
  return a.size === b.size && a.actionsBelow === b.actionsBelow && a.movedAtWidth === b.movedAtWidth
}

/**
 * Makes the title fit on a phone without being cut off. It is measured again when the header or the
 * title changes size, and when the fonts have loaded.
 */
function useFittedTitle(
  heading: RefObject<HTMLElement | null>,
  isPhone: boolean,
  hasActions: boolean,
): TitleFit {
  const [fit, setFit] = useState(FULL_TITLE)

  useLayoutEffect(() => {
    const node = heading.current
    const header = node?.closest('.hv-pagehead')
    if (!isPhone || !node || !header || typeof ResizeObserver === 'undefined') return
    function measure() {
      const titlePart = node?.parentElement
      if (!node || !header || !titlePart) return
      const size = Number.parseFloat(getComputedStyle(node).fontSize)
      const values: TitleMeasure = {
        textWidth: node.scrollWidth,
        size,
        room: titlePart.clientWidth,
        contextWidth: titlePart.querySelector('.hv-pagehead-context')?.scrollWidth ?? 0,
        headerWidth: header.clientWidth,
        hasActions,
      }
      setFit((current) => {
        const next = fitTitle(current, values)
        return sameFit(current, next) ? current : next
      })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    observer.observe(header)
    let current = true
    void document.fonts?.ready.then(() => {
      if (current) measure()
    })
    return () => {
      current = false
      observer.disconnect()
    }
  }, [heading, isPhone, hasActions])

  return isPhone ? fit : FULL_TITLE
}

/**
 * Whether the element's text is shortened with "…" on an iPad, where the header has one line. Then
 * the full title goes in the title attribute.
 */
function useIsCut(element: RefObject<HTMLElement | null>, active: boolean): boolean {
  const [cut, setCut] = useState(false)
  useLayoutEffect(() => {
    const node = element.current
    if (!active || !node || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setCut(node.scrollWidth > node.clientWidth))
    observer.observe(node)
    return () => observer.disconnect()
  }, [element, active])
  return active && cut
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

/**
 * "Tir. 8. dec." with the week as a small muted tag, for pages about one day. On a phone the tag
 * stays on the context line, so the day and the week are one line under the title.
 */
export function DayContext({ day, week }: { day: string; week: string }) {
  const isPhone = useIsPhone()
  if (isPhone) {
    return (
      <span className="hv-pagehead-context">
        {day}
        <span className="hv-week">{week}</span>
      </span>
    )
  }
  return (
    <>
      <span className="hv-pagehead-context">{day}</span>
      <span className="hv-week">{week}</span>
    </>
  )
}
