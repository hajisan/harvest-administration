import { X } from 'lucide-react'
import { useRef } from 'react'
import { IconButton } from '../ui/IconButton'
import { ListRow } from '../ui/ListRow'
import type { Category, Crop } from './cropsApi'
import { byCropLabel, cropLabel } from './cropText'

interface Props {
  crops: readonly Crop[]
  categories: readonly Category[]
  onRemove(cropId: string): void
}

/** The chosen crops with a cross to take each out, in the same order as the list (US-HL-07 AC3). */
export function ChosenCrops({ crops, categories, onRemove }: Props) {
  const list = useRef<HTMLUListElement>(null)
  const ordered = categories.flatMap((category) =>
    crops
      .filter((crop) => crop.categoryId === category.id)
      .sort(byCropLabel)
      .map((crop) => ({ crop, category })),
  )

  function remove(cropId: string) {
    // The cross goes with its row, so focus moves to the list instead of being lost.
    list.current?.focus({ preventScroll: true })
    onRemove(cropId)
  }

  return (
    <ul ref={list} className="hv-list app-chosen-crops" aria-label="Valgte" tabIndex={-1}>
      {ordered.map(({ crop, category }) => (
        <ListRow
          key={crop.id}
          title={cropLabel(crop)}
          sub={category.name}
          end={
            <IconButton
              quiet
              icon={X}
              aria-label={`Fjern ${cropLabel(crop)} fra de valgte`}
              onClick={() => remove(crop.id)}
            />
          }
        />
      ))}
    </ul>
  )
}
