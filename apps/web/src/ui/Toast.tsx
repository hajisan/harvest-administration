import { X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { IconButton } from './IconButton'
import { ToastContext, type ToastAction } from './toastContext'
import { Presence } from './Presence'

/** How long a toast stays when nobody touches it (Toast in the design system). */
export const TOAST_MS = 5000

interface Shown {
  message: string
  action?: ToastAction
  badge?: ReactNode
  /** A new toast with the same text still starts its own time. */
  key: number
}

/**
 * Gives the pages a toast and draws it: on an iPad at the bottom left over the list, on a phone
 * under the top bar, so it never covers the end of the list (#162). It stays while a finger or the
 * pointer is on it, and the cross closes it before its time. «Fortryd» is shown only where the API can undo the change, e.g. closing a line in Vejning (US-VE-04).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null)
  const [held, setHeld] = useState(false)
  const counter = useRef(0)

  const show = useCallback((message: string, action?: ToastAction, badge?: ReactNode) => {
    counter.current += 1
    setShown({ message, action, badge, key: counter.current })
    // A toast closed under the pointer never tells that the pointer left it.
    setHeld(false)
  }, [])

  useEffect(() => {
    if (!shown || held) return
    const timer = setTimeout(() => setShown(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [shown, held])

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="hv-toast-dock app-toast-dock">
        <Presence>
          {shown && (
            <div
              key={shown.key}
              className="hv-toast"
              role="status"
              onPointerEnter={() => setHeld(true)}
              onPointerLeave={() => setHeld(false)}
            >
              <div className="app-toast-text">
                <span>{shown.message}</span>
                {shown.badge}
              </div>
              <IconButton icon={X} aria-label="Luk besked" quiet onClick={() => setShown(null)} />
              {shown.action && (
                <button
                  type="button"
                  className="hv-btn"
                  onClick={() => {
                    setShown(null)
                    shown.action?.onSelect()
                  }}
                >
                  {shown.action.label}
                </button>
              )}
            </div>
          )}
        </Presence>
      </div>
    </ToastContext.Provider>
  )
}
