import { afterEach, describe, expect, it, vi } from 'vitest'
import { newEntryKey } from './entryKey'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('a key for each weighing entry (US-OF-01 AC2)', () => {
  it('is a new UUID every time', () => {
    const first = newEntryKey()

    expect(first).toMatch(UUID_V4)
    expect(newEntryKey()).not.toBe(first)
  })

  it('is a UUID also on plain HTTP, where crypto.randomUUID is missing', () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })

    expect(newEntryKey()).toMatch(UUID_V4)
  })
})
