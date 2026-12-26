import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Vitest runs without globals, so Testing Library cannot register its own cleanup.
afterEach(cleanup)

/**
 * A request that a test did not replace with a fake fails at once, as if the device were offline.
 * A real request would go to the jsdom origin, and when it fails depends on the machine and on what
 * listens on that port, so a test could pass or fail by timing (#149). The URL in the error tells
 * which API a test still has to fake.
 */
globalThis.fetch = async (input: RequestInfo | URL) => {
  const url = input instanceof Request ? input.url : String(input)
  throw new TypeError(`Unmocked request in a test: ${url}`)
}
