import { useCallback, useState } from 'react'

export interface CropSelection {
  /** The ids of the chosen crops. */
  chosen: ReadonlySet<string>
  /** Chooses the crop, or removes it when it is already chosen (US-HL-07 AC2). */
  toggle(cropId: string): void
  /** Chooses several crops as well, e.g. a whole category (US-HL-04). */
  add(cropIds: readonly string[]): void
  /** Takes crops out, e.g. those that turned out not to be possible. The rest stay chosen. */
  remove(cropIds: readonly string[]): void
  /** Starts over with nothing chosen. */
  clear(): void
}

/**
 * Several chosen crops (US-HL-07, US-HL-04). It is kept apart from the list they are chosen in, so searching
 * and collapsing a category never change what is chosen.
 */
export function useCropSelection(): CropSelection {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())

  const toggle = useCallback((cropId: string) => {
    setChosen((before) => {
      const next = new Set(before)
      if (!next.delete(cropId)) next.add(cropId)
      return next
    })
  }, [])

  const add = useCallback((cropIds: readonly string[]) => {
    setChosen((before) => new Set([...before, ...cropIds]))
  }, [])

  const remove = useCallback((cropIds: readonly string[]) => {
    setChosen((before) => new Set([...before].filter((id) => !cropIds.includes(id))))
  }, [])

  const clear = useCallback(() => setChosen(new Set()), [])

  return { chosen, toggle, add, remove, clear }
}
