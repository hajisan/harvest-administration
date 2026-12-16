import { Tag } from 'lucide-react'
import { useMemo, useState } from 'react'
import { cropLabel } from '../crops/cropText'
import type { Category, Crop } from '../crops/cropsApi'
import type { TagColour } from '../customers/tagColours'
import { amountLabel } from '../orders/orderText'
import { CustomerTag } from '../ui/CustomerTag'
import { Field } from '../ui/Field'
import { SelectButton } from '../ui/SelectButton'
import { StatusBadge } from '../ui/StatusBadge'
import { ALL_CATEGORIES, cropRows, cropsPerCategory } from './cropRows'
import type { CropLine, Totals } from './overviewApi'
import { kgLabel } from './overviewText'

/** A column of the table: the customers in the same order as the cards above it. */
export interface CustomerColumn {
  customerId: string
  name: string
  tagColour?: TagColour
}

interface Props {
  lines: readonly CropLine[]
  crops: ReadonlyMap<string, Crop>
  categories: readonly Category[]
  customers: readonly CustomerColumn[]
}

/**
 * Overblik per crop (US-OV-02): kg and kr. per crop and customer for the period chosen above, with
 * a search on the crop's name and variety and a filter on the categories from Indstillinger. A
 * crop with several prices in the period is one line. Weighings missing a price count in kg but not
 * in kr., and the amount is then marked «Mangler pris».
 */
export function CropTotalsTable({ lines, crops, categories, customers }: Props) {
  const [query, setQuery] = useState('')
  const [categoryId, setCategoryId] = useState(ALL_CATEGORIES)
  const rows = useMemo(
    () => cropRows(lines, crops, categories, query, categoryId),
    [lines, crops, categories, query, categoryId],
  )
  const counts = useMemo(() => cropsPerCategory(lines, crops), [lines, crops])

  return (
    <section className="app-crop-totals" aria-label="Pr. afgrøde">
      <div className="app-crop-totals-top">
        <Field
          label="Søg afgrøde"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <SelectButton
          label="Kategori"
          labelHidden
          value={categoryId}
          options={[
            { value: ALL_CATEGORIES, label: 'Alle kategorier', short: 'Alle' },
            ...categories.map((category) => ({
              value: category.id,
              label: `${category.name} (${counts.get(category.id) ?? 0})`,
              short: category.name,
            })),
          ]}
          onChange={setCategoryId}
        />
      </div>
      {rows.length === 0 ? (
        <p className="app-crop-totals-empty">{emptyText(lines.length, query)}</p>
      ) : (
        <div className="app-crop-totals-scroll">
          <table className="hv-table app-crop-table">
            <thead>
              <tr>
                <th scope="col">Afgrøde</th>
                {customers.map((customer) => (
                  <th key={customer.customerId} scope="col" className="num">
                    <CustomerTag customer={customer} />
                  </th>
                ))}
                <th scope="col" className="num">
                  I alt
                </th>
                <th scope="col" className="num">
                  Beløb
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.cropId}>
                  <th scope="row">{row.crop ? cropLabel(row.crop) : '–'}</th>
                  {customers.map((customer) => (
                    <CustomerCell
                      key={customer.customerId}
                      totals={row.cells.get(customer.customerId)}
                    />
                  ))}
                  <td className="num app-crop-kg">{kgLabel(row.total.netGrams)}</td>
                  <td className="num">
                    <Amount totals={row.total} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/** kg on the first line and kr. under it, as AC1 asks for both per crop and customer. */
function CustomerCell({ totals }: { totals: Totals | undefined }) {
  if (!totals) return <td className="num">–</td>
  return (
    <td className="num">
      <span className="app-crop-cell">
        {kgLabel(totals.netGrams)}
        <small>{onlyMissingPrices(totals) ? '–' : amountLabel(Number(totals.amount))}</small>
      </span>
    </td>
  )
}

/**
 * The crop's amount, and «Mangler pris» when some of its weighings have no price yet. When none of
 * them has a price, there is no amount to show, only the badge.
 */
function Amount({ totals }: { totals: Totals }) {
  const missing = totals.missingPriceWeighings > 0
  return (
    <span className="app-crop-amount">
      {!onlyMissingPrices(totals) && amountLabel(Number(totals.amount))}
      {missing && (
        <StatusBadge tone="warn" icon={Tag}>
          Mangler pris
        </StatusBadge>
      )}
    </span>
  )
}

function onlyMissingPrices(totals: Totals): boolean {
  return totals.missingPriceWeighings > 0 && totals.missingPriceWeighings === totals.weighings
}

function emptyText(linesInPeriod: number, query: string): string {
  if (linesInPeriod === 0) return 'Ingen vejninger i perioden.'
  return query.trim()
    ? 'Ingen afgrøder passer til søgningen.'
    : 'Ingen afgrøder fra kategorien i perioden.'
}
