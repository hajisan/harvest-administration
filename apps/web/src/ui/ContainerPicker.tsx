import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { Icon } from './Icon'

export interface ContainerChoice {
  id: string
  /** The gardeners' own word: "Kasse", "1 L kondibøtte". */
  name: string
  /** "Tara 1.200 g". */
  sub: string
  /** The container's drawing, shown on its plate. "Ingen beholder" has none, only its text. */
  drawing?: ReactNode
  /** «Bestilt» on the ordered container, which stands first. */
  mark?: string
}

interface Props {
  label: string
  choices: ContainerChoice[]
  value: string | undefined
  onChange(id: string): void
  /**
   * `row`: one horizontal row of small cards with drawing and name, as in the weighing sheet on a
   * phone (WeighingSheet in the design system). The tare is then left out.
   */
  layout?: 'cards' | 'row'
}

/**
 * Chooses a container by its drawing and name (ContainerPicker in the design system). The chosen
 * card is filled, ringed and ticked.
 */
export function ContainerPicker({ label, choices, value, onChange, layout = 'cards' }: Props) {
  if (layout === 'row') {
    return (
      <div className="app-container-row" role="radiogroup" aria-label={label}>
        {choices.map((choice) => (
          <button
            key={choice.id}
            type="button"
            className="hv-tile app-container-tile"
            role="radio"
            aria-checked={choice.id === value}
            onClick={() => {
              if (choice.id !== value) onChange(choice.id)
            }}
          >
            {choice.drawing}
            {choice.name}
            {choice.mark && <span className="app-visually-hidden">, {choice.mark}</span>}
          </button>
        ))}
      </div>
    )
  }
  return (
    <div className="hv-containers" role="radiogroup" aria-label={label}>
      {choices.map((choice) => {
        const chosen = choice.id === value
        return (
          <button
            key={choice.id}
            type="button"
            className="hv-container"
            role="radio"
            aria-checked={chosen}
            onClick={() => {
              if (!chosen) onChange(choice.id)
            }}
          >
            {choice.drawing && (
              <span className="hv-cplate" aria-hidden="true">
                {choice.drawing}
              </span>
            )}
            <span className="hv-container-text">
              <b>{choice.name}</b>
              <span>{choice.sub}</span>
            </span>
            {choice.mark && <span className="hv-container-ordered">{choice.mark}</span>}
            <span className="hv-container-check" aria-hidden="true">
              <Icon icon={Check} />
            </span>
          </button>
        )
      })}
    </div>
  )
}
