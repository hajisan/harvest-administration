import { Info, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ContainerDrawing } from '../containers/ContainerIcon'
import { ChosenCrops } from '../crops/ChosenCrops'
import { CropPicker } from '../crops/CropPicker'
import type { Crop } from '../crops/cropsApi'
import { byCropLabel } from '../crops/cropText'
import type { CropSelection } from '../crops/useCropSelection'
import { useIsPhone } from '../shell/useIsPhone'
import { Banner, FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { ContainerPicker } from '../ui/ContainerPicker'
import { ListDetail } from '../ui/ListDetail'
import { Presence } from '../ui/Presence'
import { SegmentedControl } from '../ui/SegmentedControl'
import { Sheet } from '../ui/Sheet'
import { StatusPicker } from '../ui/StatusPicker'
import { Stepper } from '../ui/Stepper'
import type { MasterData } from './AddCrops'
import { cropCount } from './addCropsText'
import { CategoryFilter } from './CategoryFilter'
import {
  affectsOrders,
  canUseContainer,
  changeButtonText,
  NO_CONTAINERS,
  noneCanUseText,
  noneChangedText,
  notUsableText,
  orderedText,
  ORDERS_LOADING,
  ORDERS_UNKNOWN,
  removedText,
} from './changeCropsText'
import { changeSeveralFailureText } from './failureText'
import type {
  ChangeItemsFailure,
  HarvestPlan,
  HarvestPlanItem,
  HarvestPlanItemsChange,
  HarvestPlanItemStatus,
  HarvestPlansApi,
} from './harvestPlansApi'
import { ListStatus } from './ListStatus'
import { ALL_CATEGORIES, plannedCategories } from './plannedCategories'
import { containerInText, harvestsNothing, quantityLabel, statusOptions } from './planText'

/** What was saved: the changed items, and every crop left as it is because of the container. */
export interface CropsChanged {
  change: HarvestPlanItemsChange
  changed: HarvestPlanItem[]
  notChangedCropIds: string[]
}

interface Props {
  plan: HarvestPlan
  master: MasterData
  api: HarvestPlansApi
  /** Kept by the page, which warns before another week is shown while crops are chosen. */
  selection: CropSelection
  /** The category the list is narrowed to. The others are collapsed to begin with. */
  categoryId: string
  onCategory(categoryId: string): void
  /** Waits for a change to one crop that is still on its way, so it cannot arrive after this one. */
  beforeSave(): Promise<void>
  onSaving(saving: boolean): void
  onChanged(result: CropsChanged): void
  /** The page reloads what has changed. The text about it is shown here, over the button. */
  onFailed(failure: ChangeItemsFailure): void
  /** Crops the API says cannot use the container, although the page thought so. */
  onUnlinked(cropIds: string[], containerId: string): void
  onSessionEnded(): void
  onCancel(): void
}

type What = 'status' | 'quantity'

const WHAT = [
  { value: 'status', label: 'Status' },
  { value: 'quantity', label: 'Mængde' },
] as const

/**
 * Sets a status or a quantity on several crops of the plan at once (US-HL-04). The crops are chosen
 * in the list on the left, and what they get is on the right. On a phone that is a view of its own
 * after the list. Nothing is saved until the button is tapped, which says what happens to how many.
 * If saving fails, what is chosen stays chosen, without crops that are no longer on the plan.
 */
export function ChangeCrops({
  plan,
  master,
  api,
  selection,
  categoryId,
  onCategory,
  beforeSave,
  onSaving,
  onChanged,
  onFailed,
  onUnlinked,
  onSessionEnded,
  onCancel,
}: Props) {
  const isPhone = useIsPhone()
  const { chosen, toggle, add, remove } = selection
  const [editing, setEditing] = useState(false)
  const [what, setWhat] = useState<What>('status')
  const [status, setStatus] = useState<HarvestPlanItemStatus>()
  const [containerId, setContainerId] = useState<string>()
  const [containerCount, setContainerCount] = useState(1)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<{ text: string; offline: boolean } | null>(null)
  const [missing, setMissing] = useState<string | null>(null)
  const [showingChosen, setShowingChosen] = useState(false)
  const ordered = useOrderedCrops(api, plan.id, onSessionEnded)

  const items = useMemo(
    () => new Map(plan.items.map((item) => [item.cropId, item] as const)),
    [plan],
  )
  const crops = useMemo(
    () => plan.items.flatMap((item) => master.crops.get(item.cropId) ?? []),
    [plan, master],
  )
  const chosenCrops = crops.filter((crop) => chosen.has(crop.id)).sort(byCropLabel)
  const count = chosenCrops.length

  const canUse = (crop: Crop, id: string) => {
    const item = items.get(crop.id)
    return item !== undefined && canUseContainer(crop, item, id)
  }
  const container = containerId === undefined ? undefined : master.containers.get(containerId)
  // The chosen container stays in the list when the crops that could use it are taken out again.
  const containers = [...master.containers.values()].filter(
    ({ id }) => id === containerId || chosenCrops.some((crop) => canUse(crop, id)),
  )
  const usable = container ? chosenCrops.filter((crop) => canUse(crop, container.id)) : chosenCrops
  const notUsable = chosenCrops.filter((crop) => !usable.includes(crop))

  let change: HarvestPlanItemsChange | null = null
  if (what === 'status' && status) change = { status }
  if (what === 'quantity' && container) change = { containerCount, containerId: container.id }
  const changing = what === 'status' ? chosenCrops : usable

  /** Why the button cannot save now, or null when it can. */
  function whatIsMissing(): string | null {
    if (count === 0) return 'Vælg mindst én afgrøde.'
    if (what === 'status') return change ? null : 'Vælg en status.'
    if (containers.length === 0) return 'Mængden kan ikke gemmes uden en beholder.'
    if (!container) return 'Vælg en beholder.'
    return usable.length === 0 ? 'Vælg en anden beholder.' : null
  }

  /** What is being saved stays as it was sent. */
  function unlessSaving(act: () => void) {
    if (saving) return
    setMissing(null)
    setFailure(null)
    act()
  }

  function setBusy(busy: boolean) {
    setSaving(busy)
    onSaving(busy)
  }

  async function save() {
    const reason = whatIsMissing()
    if (reason || !change) {
      setMissing(reason)
      return
    }
    setBusy(true)
    setFailure(null)
    await beforeSave()
    const result = await api.changeItems(
      plan.id,
      changing.map((crop) => crop.id),
      change,
    )
    setBusy(false)
    if (!result.ok) {
      const { reason: why, removedCropIds } = result
      remove(removedCropIds)
      setFailure({
        text:
          removedCropIds.length > 0
            ? removedText(
                removedCropIds.flatMap((id) => master.crops.get(id) ?? []),
                count - removedCropIds.length,
              )
            : changeSeveralFailureText[why],
        offline: why === 'unavailable',
      })
      onFailed({ reason: why, removedCropIds })
      return
    }
    const { changed, notChangedCropIds } = result.value
    if (container && notChangedCropIds.length > 0) onUnlinked(notChangedCropIds, container.id)
    if (container && changed.length === 0) {
      setFailure({ text: noneChangedText(container), offline: false })
      return
    }
    onChanged({
      change,
      changed,
      notChangedCropIds: [
        ...(what === 'quantity' ? notUsable.map((crop) => crop.id) : []),
        ...notChangedCropIds,
      ],
    })
  }

  const overview = (
    <ChosenCrops
      crops={chosenCrops}
      categories={master.categories}
      onRemove={(cropId) => unlessSaving(() => toggle(cropId))}
    />
  )

  const panel = (
    <section className="app-detail" aria-label="Ret valgte afgrøder">
      <div className="app-change-head">
        <h2 aria-live="polite">
          {count === 0 ? 'Ingen afgrøder valgt' : `${cropCount(count)} valgt`}
        </h2>
        {count > 0 && <Button onClick={() => setShowingChosen(true)}>Vis valgte</Button>}
      </div>
      {count === 0 ? (
        <p className="app-plan-hint">Tryk på de afgrøder, der skal have ny status eller mængde.</p>
      ) : (
        <>
          <SegmentedControl
            label="Hvad skal rettes"
            segments={WHAT}
            value={what}
            onChange={(next) => unlessSaving(() => setWhat(next))}
          />
          {what === 'status' && (
            <StatusPicker
              label={`Status i uge ${plan.isoWeek}`}
              options={statusOptions}
              value={status}
              onChange={(next) => unlessSaving(() => setStatus(next))}
            />
          )}
          {what === 'quantity' &&
            (containers.length === 0 ? (
              <p className="app-plan-hint">{NO_CONTAINERS}</p>
            ) : (
              <ContainerPicker
                label="Beholder"
                choices={containers.map(({ id, name, icon }) => ({
                  id,
                  name,
                  sub: `${chosenCrops.filter((crop) => canUse(crop, id)).length} af ${cropCount(count)}`,
                  drawing: <ContainerDrawing icon={icon} />,
                }))}
                value={containerId}
                onChange={(next) => unlessSaving(() => setContainerId(next))}
              />
            ))}
          {what === 'quantity' && container && notUsable.length > 0 && (
            <Banner tone="warn" icon={TriangleAlert}>
              {usable.length === 0
                ? noneCanUseText(container)
                : notUsableText(notUsable, container)}
            </Banner>
          )}
          <OrdersNotice ordered={ordered} chosen={chosenCrops} change={change} />
          {what === 'quantity' && container && usable.length > 0 && (
            <Stepper
              label={`Antal × ${containerInText(container)}`}
              value={containerCount}
              onChange={(next) => unlessSaving(() => setContainerCount(next))}
            />
          )}
        </>
      )}
    </section>
  )

  const choosing = isPhone && !editing
  const categories = plannedCategories(plan, master)
  const filter = categories.some(({ category }) => category.id === categoryId)
    ? categoryId
    : ALL_CATEGORIES
  return (
    <div className="app-change-crops">
      <ListDetail
        listLabel="Vælg afgrøder"
        listTop={
          <div className="app-list-top app-list-top-row">
            {categories.length > 1 && (
              <CategoryFilter categories={categories} value={filter} onChange={onCategory} />
            )}
            <Button onClick={() => unlessSaving(onCancel)}>Annuller</Button>
          </div>
        }
        list={
          <CropPicker
            // Another category in the filter opens that one and collapses the others.
            key={filter}
            label="Afgrøder på høstlisten"
            crops={crops}
            categories={master.categories}
            chosen={chosen}
            onToggle={(cropId) => unlessSaving(() => toggle(cropId))}
            onToggleAll={(cropIds, choose) =>
              unlessSaving(() => (choose ? add(cropIds) : remove(cropIds)))
            }
            openCategoryId={filter === ALL_CATEGORIES ? undefined : filter}
            subOf={(crop) => {
              const item = items.get(crop.id)
              return item ? <ListStatus item={item} /> : '–'
            }}
            endOf={(crop) => {
              const item = items.get(crop.id)
              if (!item || harvestsNothing(item.status)) return undefined
              return quantityLabel(item, master.containers)
            }}
            emptyText="Der er ingen afgrøder på høstlisten."
          />
        }
        detail={choosing ? null : panel}
        hint=""
        backLabel="Tilbage til afgrøderne"
        onBack={() => unlessSaving(() => setEditing(false))}
      />
      <footer className="app-period-foot app-change-crops-foot">
        {failure && <FailureBanner offline={failure.offline}>{failure.text}</FailureBanner>}
        {missing && (
          <p className="app-muted" role="status">
            {missing}
          </p>
        )}
        {choosing ? (
          <Button
            variant="primary"
            large
            onClick={() => {
              if (count === 0) setMissing(whatIsMissing())
              else {
                setMissing(null)
                setEditing(true)
              }
            }}
          >
            Ret {count === 0 ? 'afgrøder' : cropCount(count)}
          </Button>
        ) : (
          <Button variant="primary" large saving={saving} onClick={() => void save()}>
            {change && changing.length > 0
              ? changeButtonText(changing.length, change, master.containers)
              : `Sæt ${what === 'status' ? 'status' : 'mængde'}`}
          </Button>
        )}
      </footer>
      <Presence>
        {showingChosen && count > 0 && (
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

/** The ids of the ordered crops, or why they are not known. */
type OrderedCrops = ReadonlySet<string> | 'loading' | 'unknown'

/** Read when crops start to be chosen, so it is as fresh as it can be without asking all the time. */
function useOrderedCrops(
  api: HarvestPlansApi,
  planId: string,
  onSessionEnded: () => void,
): OrderedCrops {
  const [ordered, setOrdered] = useState<OrderedCrops>('loading')
  const sessionEnded = useRef(onSessionEnded)
  useEffect(() => {
    sessionEnded.current = onSessionEnded
  })
  useEffect(() => {
    let cancelled = false
    void api.orderedCrops(planId).then((result) => {
      if (cancelled) return
      if (result.ok) setOrdered(new Set(result.value))
      else if (result.reason === 'session-ended') sessionEnded.current()
      else setOrdered('unknown')
    })
    return () => {
      cancelled = true
    }
  }, [api, planId])
  return ordered
}

interface OrdersNoticeProps {
  ordered: OrderedCrops
  chosen: readonly Crop[]
  change: HarvestPlanItemsChange | null
}

/** How many of the chosen crops are ordered, or that it is not known. Nothing when none are. */
function OrdersNotice({ ordered, chosen, change }: OrdersNoticeProps) {
  if (ordered === 'loading') return <p className="app-plan-hint">{ORDERS_LOADING}</p>
  if (ordered === 'unknown') {
    return (
      <Banner tone="warn" icon={TriangleAlert}>
        {ORDERS_UNKNOWN}
      </Banner>
    )
  }
  const crops = chosen.filter((crop) => ordered.has(crop.id))
  if (crops.length === 0) return null
  const warn = affectsOrders(change)
  return (
    <Banner tone={warn ? 'warn' : 'info'} icon={warn ? TriangleAlert : Info}>
      {orderedText(crops, change)}
    </Banner>
  )
}
