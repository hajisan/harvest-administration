import { startTransition, useEffect, useLayoutEffect, useState } from 'react'
import { flushSync } from 'react-dom'

/**
 * Whether the version for paper of `shown` should be on the page. A long document has one of its own,
 * and it is rendered after the screen has been drawn, so it does not make the page slower to show.
 * «Udskriv» waits for it. Printing from the browser's own menu cannot be made to wait, so what is
 * missing is rendered at once when the browser says that it is about to print.
 */
export function usePrintoutReady(shown: object | null): boolean {
  const [readyFor, setReadyFor] = useState<object | null>(null)

  // Before the document is drawn, so there is no moment where it can be printed without this.
  useLayoutEffect(() => {
    const finish = () => flushSync(() => setReadyFor(shown))
    window.addEventListener('beforeprint', finish)
    return () => window.removeEventListener('beforeprint', finish)
  }, [shown])

  useEffect(() => {
    startTransition(() => setReadyFor(shown))
  }, [shown])

  return shown !== null && readyFor === shown
}
