import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ToastContext } from './toastContext'

/** How long a toast stays when nobody touches it (Toast in the design system). */
export const TOAST_MS = 5000

interface Shown {
  message: string
  /** A new toast with the same text still starts its own time. */
  key: number
}

/**
 * Gives the pages a toast and draws it: on an iPad at the bottom left over the list, on a phone
 * across the bottom over the navigation. It stays while a finger or the pointer is on it. There is
 * no "Fortryd", because the API cannot undo the changes (#112).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null)
  const [held, setHeld] = useState(false)
  const counter = useRef(0)

  const show = useCallback((message: string) => {
    counter.current += 1
    setShown({ message, key: counter.current })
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
        {shown && (
          <div
            key={shown.key}
            className="hv-toast"
            role="status"
            onPointerEnter={() => setHeld(true)}
            onPointerLeave={() => setHeld(false)}
          >
            {shown.message}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}
