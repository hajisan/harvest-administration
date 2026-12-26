import { Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import type { Customer } from '../customers/customersApi'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { SelectButton, type SelectOption } from '../ui/SelectButton'
import { Sheet } from '../ui/Sheet'
import { CustomerChoice } from '../weighing/CustomerChoice'
import type { UnweighedLine } from './unweighedLinesApi'
import {
  lineAmountLabel,
  MAX_QUANTITY,
  MAX_TEXT_LENGTH,
  oreToKroner,
  parseUnitPriceOre,
  unitPriceInput,
} from './unweighedLineText'

/** What the sheet saves: the values of a new or changed line, and the day for a new one. */
export interface UnweighedLineValues {
  customerId: string
  description: string
  quantity: number
  unitPrice: number
  /** Only when the sheet offers days, on the monthly statement. */
  lineDate?: string
}

/** Why the sheet could not save, shown in it: the text and whether there was no connection. */
export interface SaveProblem {
  text: string
  offline: boolean
}

interface Props {
  /** The invoiced customers that are not archived (AC4). */
  customers: readonly Customer[]
  /** The line to change. Without it the sheet adds a new one. */
  line?: UnweighedLine
  /** The days to choose from for a new line, on the monthly statement. Vejning uses today. */
  days?: readonly SelectOption[]
  /** Saves the values and answers null, or why it could not. The sheet stays open on a problem. */
  onSave(values: UnweighedLineValues): Promise<SaveProblem | null>
  /** «Slet linje», only when changing a line. */
  onDelete?(): void
  onClose(): void
}

type FieldName = 'text' | 'quantity' | 'price' | 'customer' | 'day'

/**
 * «Linje uden vejning» (Sheet in the design system): something not weighed, e.g. a bucket of
 * flowers, with text, quantity, price per piece and customer (US-MO-04). The amount is shown before
 * saving, worked out in whole øre as the API does. Changing a line has «Slet linje» too.
 */
export function UnweighedLineSheet({ customers, line, days, onSave, onDelete, onClose }: Props) {
  const [text, setText] = useState(line?.description ?? '')
  const [quantity, setQuantity] = useState(line ? String(line.quantity) : '1')
  const [price, setPrice] = useState(line ? unitPriceInput(line.unitPrice) : '')
  // With one customer there is nothing to choose.
  const [customerId, setCustomerId] = useState(
    line?.customerId ?? (customers.length === 1 ? customers[0].id : ''),
  )
  const [day, setDay] = useState('')
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<SaveProblem | null>(null)

  const quantityValue = /^\d{1,4}$/.test(quantity.trim()) ? Number(quantity.trim()) : null
  const priceOre = parseUnitPriceOre(price)
  const errors: Record<FieldName, string | null> = {
    text:
      text.trim() === ''
        ? 'Skriv, hvad linjen er, fx spand med blomster.'
        : text.trim().length > MAX_TEXT_LENGTH
          ? `Skriv højst ${MAX_TEXT_LENGTH} tegn.`
          : null,
    quantity:
      quantityValue === null || quantityValue < 1 || quantityValue > MAX_QUANTITY
        ? `Skriv et antal fra 1 til ${MAX_QUANTITY}.`
        : null,
    price: priceOre === null ? 'Skriv prisen pr. stk., fx 200 eller 12,50.' : null,
    customer: customerId === '' ? 'Vælg kunden.' : null,
    day: days && !line && day === '' ? 'Vælg datoen.' : null,
  }
  const shownError = (field: FieldName) => (tried ? errors[field] : null)

  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setTried(true)
    if (Object.values(errors).some(Boolean) || quantityValue === null || priceOre === null) return
    setSaving(true)
    setProblem(null)
    const result = await onSave({
      customerId,
      description: text.trim(),
      quantity: quantityValue,
      unitPrice: oreToKroner(priceOre),
      lineDate: days && !line ? day : undefined,
    })
    setSaving(false)
    setProblem(result)
  }

  return (
    <Sheet
      title={line ? 'Ret linje uden vejning' : 'Linje uden vejning'}
      locked={saving}
      onClose={onClose}
    >
      <form className="app-form" noValidate onSubmit={(event) => void save(event)}>
        {problem && <FailureBanner offline={problem.offline}>{problem.text}</FailureBanner>}
        <div className="app-form" inert={saving}>
          <Field
            label="Tekst"
            name="description"
            autoComplete="off"
            maxLength={MAX_TEXT_LENGTH + 20}
            placeholder="Spand med blomster"
            error={shownError('text')}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="app-field-row">
            <Field
              label="Antal"
              name="quantity"
              inputMode="numeric"
              autoComplete="off"
              unit="stk."
              error={shownError('quantity')}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
            <Field
              label="Pris pr. stk."
              name="unitPrice"
              inputMode="decimal"
              autoComplete="off"
              unit="kr."
              error={shownError('price')}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </div>
          {days && !line && (
            <SelectButton
              label="Dato"
              value={day}
              options={[{ value: '', label: 'Vælg dato', disabled: true }, ...days]}
              onChange={setDay}
              error={shownError('day')}
            />
          )}
          <CustomerChoice
            customers={customers}
            value={customerId}
            onChange={setCustomerId}
            error={shownError('customer')}
          />
        </div>
        <p className="app-unweighed-total" aria-live="polite">
          <span>I alt</span>
          <span>
            {quantityValue !== null && quantityValue >= 1 && priceOre !== null
              ? lineAmountLabel(quantityValue, priceOre)
              : '–'}
          </span>
        </p>
        <div className="hv-sheet-actions">
          {line && onDelete && (
            <Button variant="danger" icon={Trash2} onClick={onDelete} inert={saving}>
              Slet linje
            </Button>
          )}
          <Button type="submit" variant="primary" large saving={saving}>
            {line ? 'Gem ændring' : 'Gem linje'}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
