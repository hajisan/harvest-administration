export type ApiStatus = 'checking' | 'up' | 'down'

/** Asks the API's public health endpoint whether the API and its database are up. */
export async function fetchApiStatus(signal?: AbortSignal): Promise<'up' | 'down'> {
  try {
    const response = await fetch('/actuator/health', { signal })
    if (!response.ok) return 'down'
    const body: { status?: string } = await response.json()
    return body.status === 'UP' ? 'up' : 'down'
  } catch (error) {
    if (signal?.aborted) throw error
    return 'down'
  }
}
