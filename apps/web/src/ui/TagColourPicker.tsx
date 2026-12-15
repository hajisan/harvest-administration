import { Check } from 'lucide-react'
import { useId } from 'react'
import { customerLetter } from '../customers/customerText'
import {
  discClass,
  tagClass,
  tagColourName,
  tagColours,
  type TagColour,
  type TaggedCustomer,
} from '../customers/tagColours'
import { Icon } from './Icon'

interface Props {
  /** The name being typed, which gives the tag its letter. */
  name: string
  /** The chosen colour, or undefined when no colour is free. */
  value: TagColour | undefined
  onChange(colour: TagColour): void
  /** The other active customers. Their colours cannot be chosen. */
  others: readonly TaggedCustomer[]
}

/**
 * Chooses the colour of a customer's tag (the colour picker in CustomerTag in the design system,
 * US-MD-07): the chosen tag, the free colours in palette order, and the colours other customers
 * use. A taken colour is never offered, so two active customers cannot get the same one.
 */
export function TagColourPicker({ name, value, onChange, others }: Props) {
  const labelId = useId()
  const takenId = useId()
  const taken = new Map(others.map((customer) => [customer.tagColour, customer]))
  const free = tagColours.filter((colour) => !taken.has(colour.key))
  const letter = customerLetter(name)

  return (
    <div className="hv-field app-tag-picker">
      <span id={labelId} className="label">
        Mærke
      </span>
      {value && (
        <span className="app-tag-picker-chosen">
          <span className={`hv-cust hv-cust-lg ${tagClass(value)}`}>
            <span className="hv-cust-letter" aria-hidden="true">
              {letter}
            </span>
            <span className="app-cust-name">{name}</span>
          </span>
          <span className="app-muted">{tagColourName(value)}</span>
        </span>
      )}
      {free.length > 0 && (
        <div className="hv-cust-opts" role="radiogroup" aria-labelledby={labelId}>
          {free.map((colour) => (
            <button
              key={colour.key}
              type="button"
              role="radio"
              aria-checked={colour.key === value}
              className={`hv-cust hv-cust-opt ${tagClass(colour.key)}`}
              onClick={() => onChange(colour.key)}
            >
              <span className="hv-cust-letter" aria-hidden="true">
                {letter}
              </span>
              <span>{colour.name}</span>
              <span className="hv-cust-check" aria-hidden="true">
                <Icon icon={Check} />
              </span>
            </button>
          ))}
        </div>
      )}
      {taken.size > 0 && (
        <>
          <span className="hv-cust-sub" id={takenId}>
            Bruges af andre kunder
          </span>
          <ul className="hv-cust-taken" aria-labelledby={takenId}>
            {tagColours.flatMap((colour) => {
              const owner = taken.get(colour.key)
              return owner
                ? [
                    <li key={colour.key}>
                      <span
                        className={`hv-cust-letter ${discClass(colour.key)}`}
                        aria-hidden="true"
                      >
                        {customerLetter(owner.name)}
                      </span>
                      <span>{colour.name}</span>
                      <span className="hv-cust-taken-owner">{owner.name}</span>
                    </li>,
                  ]
                : []
            })}
          </ul>
        </>
      )}
    </div>
  )
}
