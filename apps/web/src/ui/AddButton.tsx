import { Plus } from 'lucide-react'
import { useIsPhone } from '../shell/useIsPhone'
import { Button } from './Button'
import { IconButton } from './IconButton'

interface Props {
  /** "Ny sæson": the button's text on an iPad and its aria-label on a phone. */
  label: string
  onClick(): void
}

/**
 * The page header's "+ Ny ..." action. On a phone it is a plus IconButton, so the page title keeps
 * its room in the header.
 */
export function AddButton({ label, onClick }: Props) {
  const isPhone = useIsPhone()
  if (isPhone) return <IconButton quiet icon={Plus} aria-label={label} onClick={onClick} />
  return (
    <Button icon={Plus} onClick={onClick}>
      {label}
    </Button>
  )
}
