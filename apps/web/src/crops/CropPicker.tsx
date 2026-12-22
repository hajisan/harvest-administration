import { useMemo, useState } from 'react'
import { CheckRow } from '../ui/CheckRow'
import { Field } from '../ui/Field'
import { FoldingListGroup } from '../ui/ListRow'
import type { Category, Crop } from './cropsApi'
import { byCropLabel, cropLabel } from './cropText'

interface Props {
  /** Names the list for screen readers: "Afgrøder, der kan tilføjes". */
  label: string
  crops: readonly Crop[]
  categories: readonly Category[]
  chosen: ReadonlySet<string>
  onToggle(cropId: string): void
  /** Line 2 of a crop's row, never empty. */
  subOf(crop: Crop): string
  /** Shown when there are no crops to choose at all. */
  emptyText: string
}

/**
 * Chooses several crops in a list by category (US-HL-07). A category can be collapsed, and its
 * heading says how many are chosen in it. While searching, every match is shown, also in collapsed
 * categories, which are collapsed again afterwards.
 */
export function CropPicker({
  label,
  crops,
  categories,
  chosen,
  onToggle,
  subOf,
  emptyText,
}: Props) {
  const [query, setQuery] = useState('')
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  const wanted = query.trim().toLocaleLowerCase('da')
  const searching = wanted !== ''

  const groups = useMemo(
    () =>
      categories
        .map((category) => ({
          category,
          crops: crops.filter((crop) => crop.categoryId === category.id).sort(byCropLabel),
        }))
        .filter((group) => group.crops.length > 0),
    [crops, categories],
  )
  const shown = groups
    .map((group) => ({
      ...group,
      matches: group.crops.filter((crop) =>
        cropLabel(crop).toLocaleLowerCase('da').includes(wanted),
      ),
    }))
    .filter((group) => group.matches.length > 0)

  function toggleFold(categoryId: string) {
    setFolded((before) => {
      const next = new Set(before)
      if (!next.delete(categoryId)) next.add(categoryId)
      return next
    })
  }

  return (
    <>
      <Field
        label="Søg afgrøde"
        type="search"
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {shown.length === 0 ? (
        <p className="app-plan-hint">
          {searching ? 'Ingen afgrøder passer til søgningen.' : emptyText}
        </p>
      ) : (
        <ul className="hv-list app-crop-picker" aria-label={label}>
          {shown.map(({ category, crops: all, matches }) => {
            const open = searching || !folded.has(category.id)
            return [
              <FoldingListGroup
                key={category.id}
                label={category.name}
                count={matches.length}
                chosen={all.filter((crop) => chosen.has(crop.id)).length}
                open={open}
                onToggle={searching ? undefined : () => toggleFold(category.id)}
              />,
              ...(open
                ? matches.map((crop) => (
                    <CheckRow
                      key={crop.id}
                      title={cropLabel(crop)}
                      sub={subOf(crop)}
                      checked={chosen.has(crop.id)}
                      checkLabel={cropLabel(crop)}
                      onToggle={() => onToggle(crop.id)}
                    />
                  ))
                : []),
            ]
          })}
        </ul>
      )}
    </>
  )
}
