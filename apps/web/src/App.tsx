import { useEffect, useState } from 'react'
import { fetchApiStatus, type ApiStatus } from './api/health'

const statusText: Record<ApiStatus, string> = {
  checking: 'Tjekker forbindelsen til API’et …',
  up: 'API’et svarer.',
  down: 'API’et svarer ikke.',
}

export default function App() {
  const [status, setStatus] = useState<ApiStatus>('checking')

  useEffect(() => {
    const controller = new AbortController()
    fetchApiStatus(controller.signal)
      .then(setStatus)
      .catch(() => {
        // Aborted because the component unmounted. Nothing to update.
      })
    return () => controller.abort()
  }, [])

  return (
    <main>
      <h1>Høstadministration</h1>
      <p role="status" className={`status status-${status}`}>
        {statusText[status]}
      </p>
    </main>
  )
}
