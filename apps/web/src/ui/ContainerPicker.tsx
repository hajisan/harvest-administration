import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { Icon } from './Icon'

export interface ContainerChoice {
  id: string
  /** The gardeners' own word: "Kasse", "1 L kondibøtte". */
  name: string
  /** "Tara 1.200 g". */
  sub: string
  /** The container's drawing, shown on its plate. */
  drawing: ReactNode
}

interface Props {
  label: string
  choices: ContainerChoice[]
  value: string | undefined
  onChange(id: string): void
}

/**
 * Chooses a container by its drawing and name (ContainerPicker in the design system). The chosen
 * card is filled, ringed and ticked.
 */
export function ContainerPicker({ label, choices, value, onChange }: Props) {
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
            <span className="hv-cplate" aria-hidden="true">
              {choice.drawing}
            </span>
            <span className="hv-container-text">
              <b>{choice.name}</b>
              <span>{choice.sub}</span>
            </span>
            <span className="hv-container-check" aria-hidden="true">
              <Icon icon={Check} />
            </span>
          </button>
        )
      })}
    </div>
  )
}
