import { Minus, Plus, X } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { priceInvalidText } from '../prices/failureText'
import { parsePrice, priceLabel } from '../prices/priceText'
import { shiftWeek, type Day } from '../weeks/weeks'
import { FailureBanner } from './Banner'
import { Button } from './Button'
import { Field } from './Field'
import { Icon } from './Icon'
import { IconButton } from './IconButton'
import { Popover } from './Popover'

/** An ISO week, as the price list takes it. */
export interface Week {
  weekYear: number
  week: number
}

/** What went wrong, told in the panel. `offline` shows the icon for no connection. */
export interface PanelFailure {
  text: string
  offline: boolean
}

interface Props {
  /** The crop as a heading: "Pastinak". */
  cropName: string
  /** The crop inside a sentence: "pastinak". */
  cropInSentence: string
  /** The weighing the price is for: "Restaurant B, tir. 8. dec., 2.350 g". */
  about: string
  /** The weighing's week, which «Gælder fra» starts at. */
  weighingWeek: Week
  current: Day
  /** The default price valid on the weighing's day, if the crop has one. */
  validPricePerKg?: number
  anchor: HTMLElement | null
  isPhone: boolean
  /** Each answers what went wrong, or null when it is done and the panel closes. */
  onSavePrice(pricePerKg: number, from: Week): Promise<PanelFailure | null>
  onMarkFree(): Promise<PanelFailure | null>
  onUseValidPrice(): Promise<PanelFailure | null>
  onClose(): void
}

/**
 * Sets the price of a weighing that is missing one where it is shown (PricePanel in the design
 * system, US-VE-03). The price field starts empty, «Gælder fra» is the weighing's week, and a line
 * says what the price also changes. When the crop already has a price on the weighing's day, the
 * weighing can get that one.
 */
export function PricePanel({
  cropName,
  cropInSentence,
  about,
  weighingWeek,
  current,
  validPricePerKg,
  anchor,
  isPhone,
  onSavePrice,
  onMarkFree,
  onUseValidPrice,
  onClose,
}: Props) {
  const titleId = useId()
  const [price, setPrice] = useState('')
  const [from, setFrom] = useState(weighingWeek)
  const [priceError, setPriceError] = useState<string | null>(null)
  const [failure, setFailure] = useState<PanelFailure | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<PanelFailure | null>) {
    setBusy(true)
    setFailure(null)
    const failed = await action()
    setBusy(false)
    if (failed) setFailure(failed)
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const pricePerKg = parsePrice(price)
    if (pricePerKg === null) {
      setPriceError(priceInvalidText)
      return
    }
    setPriceError(null)
    void run(() => onSavePrice(pricePerKg, from))
  }

  const fromInSentence =
    from.weekYear === current.year ? `uge ${from.week}` : `uge ${from.week} i ${from.weekYear}`

  return (
    <Popover
      anchor={anchor}
      labelledBy={titleId}
      isPhone={isPhone}
      className="hv-price-panel"
      sheetClassName="hv-price-panel-sheet"
      onClose={onClose}
    >
      <form className="app-price-panel" onSubmit={save} noValidate>
        <div className="app-price-panel-head">
          <div className="app-price-panel-title">
            <b id={titleId}>Pris for {cropName}</b>
            <span className="app-price-panel-note">{about}</span>
          </div>
          <IconButton icon={X} aria-label="Luk" quiet onClick={onClose} />
        </div>
        <div className="app-price-panel-row">
          <Field
            label="Pris pr. kg"
            inputMode="decimal"
            autoComplete="off"
            unit="kr."
            value={price}
            error={priceError}
            onChange={(event) => setPrice(event.target.value)}
          />
          <div className="hv-field">
            <span className="app-price-panel-label">Gælder fra</span>
            <div className="hv-stepper" role="group" aria-label="Gælder fra">
              <button
                type="button"
                aria-label="Tidligere uge"
                onClick={() => setFrom(shiftWeek(from.weekYear, from.week, -1))}
              >
                <Icon icon={Minus} />
              </button>
              <output aria-live="polite" className="app-price-panel-week">
                Uge {from.week}
              </output>
              <button
                type="button"
                aria-label="Senere uge"
                onClick={() => setFrom(shiftWeek(from.weekYear, from.week, 1))}
              >
                <Icon icon={Plus} />
              </button>
            </div>
          </div>
        </div>
        <span className="app-price-panel-note">
          Gælder også de andre vejninger af {cropInSentence} fra {fromInSentence}.
        </span>
        {failure && <FailureBanner offline={failure.offline}>{failure.text}</FailureBanner>}
        {validPricePerKg !== undefined && (
          <Button disabled={busy} onClick={() => void run(onUseValidPrice)}>
            Brug gældende pris ({priceLabel(validPricePerKg)})
          </Button>
        )}
        <div className="app-price-panel-actions">
          <Button disabled={busy} onClick={() => void run(onMarkFree)}>
            Markér gratis
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            Gem pris
          </Button>
        </div>
      </form>
    </Popover>
  )
}
