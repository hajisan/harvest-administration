import { Delete } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Button } from './Button'
import { Icon } from './Icon'

interface Props {
  /** The digits typed so far, without separators: "1390". */
  digits: string
  onDigitsChange(digits: string): void
  /** Adds a digit to the typed ones, e.g. without a leading zero. */
  typeDigit(digits: string, digit: string): string
  /** The typed digits as a number without the unit: "1.390". Empty while nothing is typed. */
  grossText: string
  /** "Tara, 3 × deli tub". */
  tareLabel: string
  /** "− 390 g". */
  tareText: string
  /** "1.000 g", or null while nothing has been typed. */
  netText: string | null
  /** A hint, warning or failure over the save button. Shown only when there is something to say. */
  message?: ReactNode
  /** The save button's text after "Gem vejning til": the customer's tag. */
  customer: ReactNode
  /** Replaces "Gem vejning til" and the tag, e.g. «Gem ændring» when a weighing is corrected. */
  saveText?: string
  /** The entry is on its way to the server: the button says so, and nothing can be typed. */
  saving: boolean
  onSave(): void
}

const DIGIT_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9']

/**
 * The input column of the weighing screen (WeighingPad in the design system): the weight field with
 * tare and net at the top, the keypad in the middle and the save button at the bottom, each in a
 * fixed place so nothing moves while weighing. The keypad is the app's own, so the keys are large
 * enough for gloves, and a physical keyboard works too (digits, Backspace, Enter).
 */
export function WeighingPad({
  digits,
  onDigitsChange,
  typeDigit,
  grossText,
  tareLabel,
  tareText,
  netText,
  message,
  customer,
  saveText,
  saving,
  onSave,
}: Props) {
  const labelId = useId()
  // The latest values, so the keyboard listener is added once and still sees every change.
  const latest = useRef({ digits, onDigitsChange, typeDigit, saving, onSave })
  useEffect(() => {
    latest.current = { digits, onDigitsChange, typeDigit, saving, onSave }
  })

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (latest.current.saving) return
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      // Typing in a field elsewhere, such as a search, is left alone.
      if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea'))
        return
      const {
        digits: current,
        onDigitsChange: change,
        typeDigit: type,
        onSave: save,
      } = latest.current
      if (/^[0-9]$/.test(event.key)) change(type(current, event.key))
      else if (event.key === 'Backspace') change(current.slice(0, -1))
      else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) save()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="app-weighpad">
      <div className="hv-weight">
        <span id={labelId} className="label">
          Tast bruttovægt
        </span>
        <div
          className="hv-weight-field"
          role="textbox"
          aria-readonly="true"
          aria-labelledby={labelId}
        >
          {grossText}
          <span className="hv-caret" aria-hidden="true" />
          <span className="hv-unit">g</span>
        </div>
        <div className="hv-weight-tare">
          <span>{tareLabel}</span>
          <span className="hv-num">{tareText}</span>
        </div>
        <div className="hv-weight-net">
          <b>Netto</b>
          <output className={netText === null ? 'hv-empty-value' : undefined}>
            {netText ?? '–'}
          </output>
        </div>
      </div>
      <div className="hv-keypad" role="group" aria-label="Taltastatur" inert={saving}>
        {DIGIT_KEYS.map((digit) => (
          <button
            key={digit}
            type="button"
            className="hv-key"
            onClick={() => onDigitsChange(typeDigit(digits, digit))}
          >
            {digit}
          </button>
        ))}
        <button type="button" className="hv-key hv-key-fn" onClick={() => onDigitsChange('')}>
          Ryd
        </button>
        <button
          type="button"
          className="hv-key"
          onClick={() => onDigitsChange(typeDigit(digits, '0'))}
        >
          0
        </button>
        <button
          type="button"
          className="hv-key hv-key-fn"
          aria-label="Slet ét tal"
          onClick={() => onDigitsChange(digits.slice(0, -1))}
        >
          <Icon icon={Delete} />
        </button>
      </div>
      <div className="app-weighpad-end">
        {message}
        <Button
          variant="primary"
          large
          block
          className="hv-btn-save"
          saving={saving}
          onClick={onSave}
        >
          {saveText ?? <>Gem vejning til {customer}</>}
        </Button>
      </div>
    </div>
  )
}
