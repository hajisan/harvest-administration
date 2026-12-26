import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Container } from '../containers/containersApi'
import { ChosenCrops } from '../crops/ChosenCrops'
import { CropPicker } from '../crops/CropPicker'
import type { Category, Crop } from '../crops/cropsApi'
import { weeksLabel } from '../crops/cropText'
import { useCropSelection } from '../crops/useCropSelection'
import { useIsPhone } from '../shell/useIsPhone'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { ListDetail } from '../ui/ListDetail'
import { Presence } from '../ui/Presence'
import { Sheet } from '../ui/Sheet'
import { cropCount, newPlanItem, rejectedText } from './addCropsText'
import { addFailureText } from './failureText'
import type { AddFailure, HarvestPlan, HarvestPlanItem, HarvestPlansApi } from './harvestPlansApi'

/** Crops, categories and containers the plan's items point at, read once. */
export interface MasterData {
  crops: ReadonlyMap<string, Crop>
  categories: Category[]
  containers: ReadonlyMap<string, Container>
}

interface Props {
  plan: HarvestPlan
  master: MasterData
  api: HarvestPlansApi
  onAdded(items: HarvestPlanItem[]): void
  /** The page reloads what has changed. The text about it is shown here, over the button. */
  onFailed(failure: AddFailure): void
  onCancel(): void
}

/**
 * Adds one or several crops to the plan together (US-HL-07): the crops that are not archived and not
 * on the plan, by category, and the chosen ones in an overview, on an iPad in the left column and on
 * a phone in a sheet. The button with the number chosen is always on screen. If adding fails, what
 * is chosen stays chosen, without the crops that cannot be added.
 */
export function AddCrops({ plan, master, api, onAdded, onFailed, onCancel }: Props) {
  const isPhone = useIsPhone()
  const { chosen, toggle, remove } = useCropSelection()
  const [adding, setAdding] = useState(false)
  const [failure, setFailure] = useState<{ text: string; offline: boolean } | null>(null)
  const [nothingChosen, setNothingChosen] = useState(false)
  const [showingChosen, setShowingChosen] = useState(false)

  const candidates = useMemo(() => {
    const onPlan = new Set(plan.items.map((item) => item.cropId))
    return [...master.crops.values()].filter((crop) => !crop.archived && !onPlan.has(crop.id))
  }, [plan, master])
  const chosenCrops = candidates.filter((crop) => chosen.has(crop.id))
  const count = chosenCrops.length

  function change(cropId: string) {
    // What is being saved stays as it was sent.
    if (adding) return
    setNothingChosen(false)
    toggle(cropId)
  }

  async function add() {
    if (count === 0) {
      setNothingChosen(true)
      return
    }
    setAdding(true)
    setFailure(null)
    const result = await api.addItems(
      plan.id,
      chosenCrops.map((crop) => newPlanItem(crop.id)),
    )
    setAdding(false)
    if (result.ok) {
      onAdded(result.value)
      return
    }
    const { reason, rejected } = result
    remove(rejected.map((crop) => crop.cropId))
    setFailure({
      text:
        rejected.length > 0
          ? rejectedText(rejected, master.crops, count - rejected.length)
          : addFailureText[reason],
      offline: reason === 'unavailable',
    })
    onFailed({ reason, rejected })
  }

  const overview = (
    <ChosenCrops crops={chosenCrops} categories={master.categories} onRemove={change} />
  )
  return (
    <div className="app-add-crops">
      <ListDetail
        listLabel="Valgte afgrøder"
        listTop={
          <p className="app-chosen-head" aria-live="polite">
            Valgte afgrøder <span>{count}</span>
          </p>
        }
        list={
          !isPhone &&
          (count > 0 ? (
            overview
          ) : (
            <p className="app-list-empty">Tryk på de afgrøder, der skal på høstlisten.</p>
          ))
        }
        detail={
          <section className="app-detail" aria-label="Tilføj afgrøder">
            <h2>Tilføj afgrøder</h2>
            <CropPicker
              label="Afgrøder, der kan tilføjes"
              crops={candidates}
              categories={master.categories}
              chosen={chosen}
              onToggle={change}
              subOf={(crop) => weeksLabel(crop) ?? '–'}
              emptyText="Alle afgrøder står allerede på høstlisten."
            />
          </section>
        }
        hint=""
        backLabel="Tilbage til høstlisten"
        onBack={onCancel}
      />
      <footer className="app-period-foot app-add-crops-foot">
        {failure && <FailureBanner offline={failure.offline}>{failure.text}</FailureBanner>}
        {nothingChosen && (
          <p className="app-muted" role="status">
            Vælg mindst én afgrøde.
          </p>
        )}
        {isPhone
          ? count > 0 && (
              <Button large onClick={() => setShowingChosen(true)}>
                Vis valgte
              </Button>
            )
          : !adding && <Button onClick={onCancel}>Annuller</Button>}
        <Button
          variant="primary"
          large
          icon={isPhone ? undefined : Plus}
          saving={adding}
          onClick={() => void add()}
        >
          Tilføj {count === 0 ? 'afgrøder' : cropCount(count)}
        </Button>
      </footer>
      <Presence>
        {isPhone && showingChosen && count > 0 && (
          <Sheet
            title={count === 1 ? '1 valgt afgrøde' : `${count} valgte afgrøder`}
            onClose={() => setShowingChosen(false)}
          >
            {overview}
          </Sheet>
        )}
      </Presence>
    </div>
  )
}
