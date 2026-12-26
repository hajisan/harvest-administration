import { Trash2 } from 'lucide-react'
import { Button } from '../ui/Button'
import { Sheet } from '../ui/Sheet'

interface Props {
  /** «1.250 g spinat til Restaurant A». */
  weighing: string
  onDelete(): void
  onClose(): void
}

/**
 * «Slet vejning?» (Sheet in the design system): says what is deleted and that it can be undone
 * right after. The safe action comes first and the deletion last, filled in `error` (US-VE-02).
 */
export function DeleteWeighingSheet({ weighing, onDelete, onClose }: Props) {
  return (
    <Sheet title="Slet vejning?" onClose={onClose}>
      <p className="app-sheet-text">
        Vejningen af {weighing} slettes. Du kan fortryde lige efter, og den gemmes som slettet.
      </p>
      <div className="hv-sheet-actions">
        <Button onClick={onClose}>Behold vejningen</Button>
        <Button variant="danger-fill" icon={Trash2} onClick={onDelete}>
          Slet vejning
        </Button>
      </div>
    </Sheet>
  )
}
