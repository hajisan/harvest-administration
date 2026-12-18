import { Trash2 } from 'lucide-react'
import { Button } from '../ui/Button'
import { Sheet } from '../ui/Sheet'

interface Props {
  /** «Spand med blomster til Restaurant B». */
  line: string
  onDelete(): void
  onClose(): void
}

/**
 * «Slet linje?» (Sheet in the design system): says what is removed. It cannot be undone from the
 * toast, so the sheet asks first. The safe action comes first and the deletion last, filled in
 * `error`, as for a weighing (US-VE-02).
 */
export function DeleteUnweighedLineSheet({ line, onDelete, onClose }: Props) {
  return (
    <Sheet title="Slet linje?" onClose={onClose}>
      <p className="app-sheet-text">
        Linjen {line} slettes og tæller ikke længere med på månedsopgørelsen. Den gemmes som
        slettet.
      </p>
      <div className="hv-sheet-actions">
        <Button onClick={onClose}>Behold linjen</Button>
        <Button variant="danger-fill" icon={Trash2} onClick={onDelete}>
          Slet linje
        </Button>
      </div>
    </Sheet>
  )
}
