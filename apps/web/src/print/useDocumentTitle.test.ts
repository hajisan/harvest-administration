import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'
import { fileNameText, useDocumentTitle } from './useDocumentTitle'

describe('the title a saved PDF is named after (US-MO-02)', () => {
  it('has a hyphen for each character that cannot be in a file’s name', () => {
    expect(fileNameText('Månedsopgørelse Mad/Vin: "Kro" <A> 2026-12')).toBe(
      'Månedsopgørelse Mad-Vin- -Kro- -A- 2026-12',
    )
    expect(fileNameText('a\\b*c?d|e\nf')).toBe('a-b-c-d-e-f')
  })

  it('keeps Danish letters, spaces, commas and hyphens', () => {
    expect(fileNameText('Høstopgørelse Ærø, Å-kro 2026')).toBe('Høstopgørelse Ærø, Å-kro 2026')
  })

  it('goes back to the title in index.html without a document and when the page is left', () => {
    const { rerender, unmount } = renderHook(
      ({ title }: { title: string | null }) => useDocumentTitle(title),
      { initialProps: { title: 'Månedsopgørelse Restaurant A 2026-12' as string | null } },
    )
    expect(document.title).toBe('Månedsopgørelse Restaurant A 2026-12')
    rerender({ title: null })
    expect(indexHtml).toContain(`<title>${document.title}</title>`)
    rerender({ title: 'Månedsopgørelse Restaurant B 2026-12' })
    expect(document.title).toBe('Månedsopgørelse Restaurant B 2026-12')
    unmount()
    expect(document.title).toBe('Høst')
  })
})
