import { useEffect, useState } from 'react'
import { todayIso } from '../prices/priceText'

const CHECK_MS = 60_000

/**
 * Today on the device as an ISO date, which follows the clock past midnight. The app can stay open
 * for days on an iPad, and a weighing must get the day it is made (US-OF-02 AC11). `fixed` replaces
 * it in tests.
 */
export function useToday(fixed?: string): string {
  const [day, setDay] = useState(todayIso)
  useEffect(() => {
    const check = () => setDay(todayIso())
    const timer = setInterval(check, CHECK_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return fixed ?? day
}
