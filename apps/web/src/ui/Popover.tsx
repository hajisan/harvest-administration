import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { useLeaving } from './leaving'

interface Props {
  /** What the popover is opened from, e.g. the «Sæt pris» button or a «Mangler pris» badge. */
  anchor: HTMLElement | null
  /** The id of the popover's heading, which names the dialog. */
  labelledBy: string
  /** From the bottom on a phone, next to the anchor on an iPad and a computer. */
  isPhone: boolean
  /** The design system's class for the surface, e.g. `hv-price-panel` or `hv-missing`. */
  className: string
  /** The class that turns the surface into a sheet from the bottom on a phone. */
  sheetClassName: string
  onClose(): void
  children: ReactNode
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/** The space kept between the popover, its anchor and the edges of the window. */
const GAP = 8

/**
 * A small panel over the page, opened from the thing it is about, so the user is never sent away
 * (PricePanel in the design system). On an iPad and a computer it lies next to its anchor without
 * dimming the page. On a phone it comes from the bottom over a scrim. It closes with a tap outside
 * and Esc. Focus moves into it, stays there, and goes back to the anchor when it closes.
 */
export function Popover({
  anchor,
  labelledBy,
  isPhone,
  className,
  sheetClassName,
  onClose,
  children,
}: Props) {
  const surface = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)

  // Focus goes back to what opened the popover. WebKit does not focus a button on a tap, so the
  // anchor is used rather than the element that had focus. As in Sheet, it goes back when the
  // popover starts to move out.
  const openedFrom = useRef(anchor)
  const leaving = useLeaving()
  useEffect(() => {
    if (leaving) return
    const opener = openedFrom.current ?? (document.activeElement as HTMLElement | null)
    return () => opener?.focus()
  }, [leaving])

  // A hidden element cannot take focus, so focus moves in once the popover has its place.
  const placed = isPhone || position !== null
  useEffect(() => {
    if (placed)
      surface.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true })
  }, [placed])

  // Below the anchor, or above it when there is no room below, and always inside the window.
  useLayoutEffect(() => {
    if (isPhone || !anchor || !surface.current) return
    const place = () => {
      if (!surface.current) return
      const target = anchor.getBoundingClientRect()
      const own = surface.current.getBoundingClientRect()
      const below = target.bottom + GAP
      const top =
        below + own.height <= window.innerHeight - GAP
          ? below
          : Math.max(GAP, target.top - GAP - own.height)
      const left = Math.min(Math.max(GAP, target.left), window.innerWidth - GAP - own.width)
      setPosition({ top, left })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [anchor, isPhone, children])

  function keepFocusInside(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key !== 'Tab' || !surface.current) return
    const focusable = [...surface.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  const dialog = (
    <div
      ref={surface}
      className={
        isPhone ? `${className} ${sheetClassName} app-popover-sheet` : `${className} app-popover`
      }
      style={
        isPhone
          ? undefined
          : {
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              visibility: position ? undefined : 'hidden',
            }
      }
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={keepFocusInside}
    >
      {children}
    </div>
  )

  if (isPhone) {
    return (
      <div className="hv-scrim app-scrim" onClick={onClose}>
        {dialog}
      </div>
    )
  }
  return (
    <>
      <div className="hv-menu-scrim" aria-hidden="true" onClick={onClose} />
      {dialog}
    </>
  )
}
