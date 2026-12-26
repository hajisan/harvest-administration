import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Icon, type Glyph } from './Icon'
import { useLeaving } from './leaving'

interface DialogButton {
  /** Says what happens: «Vej færdigt», «Forlad Vejning». Never «OK», «Ja» or «Fortsæt». */
  label: string
  onSelect(): void
}

interface Props {
  /** The situation, not a question: «3 høstede varer er ikke vejet». */
  title: string
  /** What kind of message it is, on a round plate: a warning. */
  icon: Glyph
  /** The details under the title. */
  children: ReactNode
  /** The safe action. It is the primary button, has the focus and is chosen with Esc. */
  safe: DialogButton
  /** The other way out, with its own clear text. Missing when there is only one, as after a logout. */
  other?: DialogButton
}

const BUTTONS = 'button'

/**
 * Stops the work for a decision that cannot wait (Dialog in the design system): centred over the
 * scrim on an iPad, from the bottom on a phone. It is an `alertdialog` that keeps the focus inside,
 * starts on the safe action and chooses it with Esc. A tap outside changes nothing.
 */
export function Dialog({ title, icon, children, safe, other }: Props) {
  const titleId = useId()
  const textId = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const safeButton = useRef<HTMLButtonElement>(null)

  // As in Sheet: the focus goes back when the dialog starts to move out.
  const leaving = useLeaving()
  useEffect(() => {
    if (leaving) return
    const opener = document.activeElement as HTMLElement | null
    safeButton.current?.focus({ preventScroll: true })
    return () => opener?.focus()
  }, [leaving])

  function keepFocusInside(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      safe.onSelect()
      return
    }
    if (event.key !== 'Tab' || !dialog.current) return
    const buttons = [...dialog.current.querySelectorAll<HTMLElement>(BUTTONS)]
    const first = buttons[0]
    const last = buttons[buttons.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return (
    <div className="hv-scrim app-scrim">
      <div
        ref={dialog}
        className="hv-dialog-center hv-dialog app-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        onKeyDown={keepFocusInside}
      >
        <div className="app-dialog-body">
          <span className="hv-dialog-icon" aria-hidden="true">
            <Icon icon={icon} />
          </span>
          <div className="app-dialog-text">
            <h2 id={titleId}>{title}</h2>
            <div id={textId} className="app-dialog-details">
              {children}
            </div>
          </div>
        </div>
        <div className="hv-sheet-actions">
          {other && (
            <button type="button" className="hv-btn" onClick={other.onSelect}>
              {other.label}
            </button>
          )}
          <button
            ref={safeButton}
            type="button"
            className="hv-btn hv-btn-primary"
            onClick={safe.onSelect}
          >
            {safe.label}
          </button>
        </div>
      </div>
    </div>
  )
}
