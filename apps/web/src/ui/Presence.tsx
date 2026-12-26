import { useEffect, useState, type ReactNode } from 'react'
import { EXIT_MS, LeavingContext, motionAllowed } from './leaving'

interface Props {
  /** What opens and closes: a sheet, a menu or a toast, or nothing. */
  children: ReactNode
  /** False where what is shown is a part of the page and not over it, so it goes at once. */
  animated?: boolean
}

/**
 * Keeps what has closed for the 150 ms it takes to move out («Tilstande og bevægelse» in the design
 * system). It is drawn as it was when it closed, and it can no longer be tapped or focused. The CSS
 * moves it by `data-leaving`. What opens needs no help: its animation starts when it is added.
 */
export function Presence({ children, animated = true }: Props) {
  const open = Boolean(children)
  const [shown, setShown] = useState({ content: children, leaving: false, opened: 0 })

  // Set while rendering, so what closes is never missing for a frame.
  if (open && (shown.leaving || shown.content !== children)) {
    // Opened again before the last one was gone: a new one, not the old with what was typed in it.
    const opened = shown.leaving ? shown.opened + 1 : shown.opened
    setShown({ content: children, leaving: false, opened })
  } else if (!open && shown.content && !shown.leaving) {
    const leaving = animated && motionAllowed()
    setShown({ content: leaving ? shown.content : null, leaving, opened: shown.opened })
  }

  useEffect(() => {
    if (!shown.leaving) return
    const timer = setTimeout(
      () => setShown((last) => (last.leaving ? { ...last, content: null, leaving: false } : last)),
      EXIT_MS,
    )
    return () => clearTimeout(timer)
  }, [shown.leaving])

  if (!shown.content) return null
  return (
    <LeavingContext value={shown.leaving}>
      <div
        key={shown.opened}
        className="app-presence"
        data-leaving={shown.leaving || undefined}
        inert={shown.leaving}
      >
        {shown.content}
      </div>
    </LeavingContext>
  )
}
