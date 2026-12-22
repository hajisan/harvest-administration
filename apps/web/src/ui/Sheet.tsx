import { X } from 'lucide-react'
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { IconButton } from './IconButton'
import { useLeaving } from './leaving'

interface Props {
  /** A question or an action: "Ny vejning uden bestilling". */
  title: string
  /** Replaces the plain title row, e.g. the weighing's disc, crop and customer. */
  head?: ReactNode
  /** An extra class, e.g. for the weighing sheet's compact layout on a phone. */
  className?: string
  /** While what is in the sheet is saved: it does not close, so the answer is always seen. */
  locked?: boolean
  onClose(): void
  children: ReactNode
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * A task that needs focus (Sheet in the design system): a centred form sheet on an iPad and a
 * computer, a sheet from the bottom on a phone. It closes with the cross, a tap on the backdrop and
 * Esc. Focus moves into the sheet, stays there, and goes back where it came from when it closes.
 */
export function Sheet({ title, head, className, locked = false, onClose, children }: Props) {
  const titleId = useId()
  const sheet = useRef<HTMLDivElement>(null)

  // The focus goes back when the sheet starts to move out, not when it is gone, so it is never taken
  // from what opens next. It is moved without scrolling: the sheet starts below the screen.
  const leaving = useLeaving()
  useEffect(() => {
    if (leaving) return
    const opener = document.activeElement as HTMLElement | null
    sheet.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true })
    return () => opener?.focus()
  }, [leaving])

  function close() {
    if (!locked) onClose()
  }

  function keepFocusInside(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      close()
      return
    }
    if (event.key !== 'Tab' || !sheet.current) return
    const focusable = [...sheet.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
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

  return (
    <div className="hv-scrim app-scrim" onClick={close}>
      <div
        ref={sheet}
        className={`hv-sheet hv-dialog app-sheet${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={keepFocusInside}
      >
        <div className="hv-sheet-head">
          {head ? (
            <div id={titleId} className="app-sheet-title">
              {head}
            </div>
          ) : (
            <h2 id={titleId}>{title}</h2>
          )}
          <IconButton icon={X} aria-label="Luk" quiet onClick={close} />
        </div>
        {children}
      </div>
    </div>
  )
}
