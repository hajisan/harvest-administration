import { ChevronLeft, ChevronRight, Lock, Plus, Sprout, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  containersApi as defaultContainersApi,
  type Container,
  type ContainersApi,
} from '../containers/containersApi'
import {
  cropsApi as defaultCropsApi,
  type Category,
  type Crop,
  type CropsApi,
} from '../crops/cropsApi'
import { cropInSentence, cropLabel, weeksLabel } from '../crops/cropText'
import {
  addFailureText,
  createFailureText,
  loadFailureText,
  removeFailureText,
  saveFailureText,
} from '../harvestplans/failureText'
import {
  harvestPlansApi as defaultHarvestPlansApi,
  type HarvestPlan,
  type HarvestPlanItem,
  type HarvestPlanItemInput,
  type HarvestPlansApi,
  type HarvestPlansFailure,
  type HarvestPlanWeek,
  type RemoveFailure,
} from '../harvestplans/harvestPlansApi'
import { ItemEditor, type SaveTiming } from '../harvestplans/ItemEditor'
import { harvestsNothing, quantityLabel, statusLook } from '../harvestplans/planText'
import { OrganicCertNumber } from '../organisation/OrganicCertNumber'
import {
  organisationApi as defaultOrganisationApi,
  type OrganisationApi,
} from '../organisation/organisationApi'
import { Banner, FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { IconButton } from '../ui/IconButton'
import { LineHeader } from '../ui/LineHeader'
import { ListDetail } from '../ui/ListDetail'
import { ListGroup, ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { PageHeader, WeekContext } from '../ui/PageHeader'
import { SelectButton } from '../ui/SelectButton'
import { StatusBadge } from '../ui/StatusBadge'
import { useIsPhone } from '../shell/useIsPhone'
import { useToast } from '../ui/toastContext'
import { weekDatesLabel, weekLabel } from '../weeks/dateText'
import { isoWeekOf, parseIsoDay, shiftWeek, today as localToday, type Day } from '../weeks/weeks'

interface Props {
  /** Replaced in tests. */
  api?: HarvestPlansApi
  cropsApi?: CropsApi
  containersApi?: ContainersApi
  organisationApi?: OrganisationApi
  /** Today as an ISO date. Replaced in tests, so they do not depend on today's date. */
  today?: string
}

interface ShownWeek {
  weekYear: number
  week: number
}

/** Crops, categories and containers the plan's items point at, read once. */
interface MasterData {
  crops: ReadonlyMap<string, Crop>
  categories: Category[]
  containers: ReadonlyMap<string, Container>
}

/** What the detail column shows: nothing, a crop on the plan, or the view to add one. */
type Chosen = { kind: 'none' } | { kind: 'item'; id: string } | { kind: 'add' }

const NOTHING: Chosen = { kind: 'none' }

/** Why saving, adding or removing a crop failed, in the words of that action. */
interface ChangeFailure {
  text: string
  offline: boolean
}

/** The category filter's value for all categories. */
const ALL_CATEGORIES = ''

/** A stepper tap is sent after this pause, so tapping 1 → 5 is one request (US-HL-02). */
const STEPPER_PAUSE_MS = 500

/**
 * The week's harvest plan (US-HL-01, US-HL-02). It opens on the current week, and the arrows go to
 * the weeks before and after. A week without a plan offers to create it as a copy of the week
 * before. In an open week the gardener sets each crop's status, quantity and note, which are saved
 * at once, and adds and removes crops. A closed week is read-only. The list can be narrowed to one
 * category, so the gardener walks one section of the field at a time (US-HL-03).
 */
export function HarvestPlanPage({
  api = defaultHarvestPlansApi,
  cropsApi = defaultCropsApi,
  containersApi = defaultContainersApi,
  organisationApi = defaultOrganisationApi,
  today,
}: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const isPhone = useIsPhone()
  const current = useMemo<Day>(() => (today ? parseIsoDay(today) : localToday()), [today])
  const [shown, setShown] = useState<ShownWeek>(() => isoWeekOf(current))
  const [master, setMaster] = useState<MasterData | null>(null)
  const [certNumber, setCertNumber] = useState<string | undefined>(undefined)
  const [overview, setOverview] = useState<HarvestPlanWeek | null>(null)
  const [lastWeek, setLastWeek] = useState<HarvestPlanWeek | null>(null)
  const [loadFailure, setLoadFailure] = useState<HarvestPlansFailure | null>(null)
  const [createFailure, setCreateFailure] = useState<HarvestPlansFailure | null>(null)
  const [changeFailure, setChangeFailure] = useState<ChangeFailure | null>(null)
  const [creating, setCreating] = useState(false)
  const [chosen, setChosen] = useState<Chosen>(NOTHING)
  // Kept across weeks, so the gardener can walk the same section of the field the week after.
  const [categoryId, setCategoryId] = useState(ALL_CATEGORIES)

  const failed = useCallback(
    (reason: HarvestPlansFailure, show: (reason: HarvestPlansFailure) => void) => {
      if (reason === 'session-ended') sessionEnded('session-ended')
      else show(reason)
    },
    [sessionEnded],
  )

  useEffect(() => {
    let cancelled = false
    // Archived crops too: a closed week may show crops that are no longer grown.
    Promise.all([
      cropsApi.listCrops(true),
      cropsApi.listCategories(),
      containersApi.list(),
      organisationApi.own(),
    ]).then(([cropsResult, categoriesResult, containersResult, organisationResult]) => {
      if (cancelled) return
      if (organisationResult.ok) setCertNumber(organisationResult.value.organicCertNumber)
      if (cropsResult.ok && categoriesResult.ok && containersResult.ok) {
        setMaster({
          crops: new Map(cropsResult.value.map((crop) => [crop.id, crop])),
          categories: categoriesResult.value,
          containers: new Map(containersResult.value.map((container) => [container.id, container])),
        })
        return
      }
      const failure = [cropsResult, categoriesResult, containersResult].find((result) => !result.ok)
      // The lists never answer 409, so a name conflict cannot occur here.
      if (failure && !failure.ok && failure.reason !== 'name-taken') {
        failed(failure.reason, setLoadFailure)
      }
    })
    return () => {
      cancelled = true
    }
  }, [cropsApi, containersApi, organisationApi, failed])

  // The week on screen, for answers that arrive after the gardener has gone to another week.
  const shownNow = useRef(shown)
  useEffect(() => {
    shownNow.current = shown
  }, [shown])
  const isShown = (week: ShownWeek) =>
    week.weekYear === shownNow.current.weekYear && week.week === shownNow.current.week

  const loadWeek = useCallback(
    async (week: ShownWeek) => {
      const result = await api.week(week.weekYear, week.week)
      if (!isShown(week)) return
      if (result.ok) {
        setOverview(result.value)
        setLoadFailure(null)
      } else failed(result.reason, setLoadFailure)
    },
    [api, failed],
  )

  useEffect(() => {
    let cancelled = false
    const previous = shiftWeek(shown.weekYear, shown.week, -1)
    api.week(shown.weekYear, shown.week).then((result) => {
      if (cancelled) return
      if (result.ok) {
        setOverview(result.value)
        setLoadFailure(null)
      } else failed(result.reason, setLoadFailure)
    })
    // Last week's quantities under the stepper. Without them the line is left out.
    api.week(previous.weekYear, previous.week).then((result) => {
      if (!cancelled && result.ok) setLastWeek(result.value)
    })
    return () => {
      cancelled = true
    }
  }, [api, shown, failed])

  function showWeek(weeks: number) {
    setShown(shiftWeek(shown.weekYear, shown.week, weeks))
    setOverview(null)
    setLastWeek(null)
    setChosen(NOTHING)
    setCreateFailure(null)
    setChangeFailure(null)
  }

  async function createPlan(copied: boolean) {
    // The button stays active (the design system avoids disabled buttons), so a second tap waits.
    if (creating) return
    setCreating(true)
    setCreateFailure(null)
    const result = await api.create(shown.weekYear, shown.week)
    setCreating(false)
    if (result.ok) {
      const previous = shiftWeek(shown.weekYear, shown.week, -1)
      showToast(
        copied
          ? `Høstlisten for uge ${shown.week} er oprettet, kopieret fra uge ${previous.week}`
          : `Høstlisten for uge ${shown.week} er oprettet`,
      )
      await loadWeek(shown)
      return
    }
    failed(result.reason, setCreateFailure)
    // Another gardener created the week, or it closed: show the week as it is now.
    if (result.reason === 'conflict') await loadWeek(shown)
  }

  /** Puts a changed, added or removed item into the shown plan, so the list follows at once. */
  function updateItems(change: (items: HarvestPlanItem[]) => HarvestPlanItem[]) {
    setOverview((week) =>
      week?.plan ? { ...week, plan: { ...week.plan, items: change(week.plan.items) } } : week,
    )
  }

  /**
   * A change was not saved. A closed week or a removed crop reloads the week, so the page shows
   * what is true now.
   */
  function changeFailed<F extends RemoveFailure>(reason: F, texts: Record<F, string>) {
    // A change sent while leaving a week answers after the next week is shown: that week is fine.
    if (!isShown(shown) && reason !== 'session-ended') return
    if (reason === 'session-ended') {
      sessionEnded('session-ended')
      return
    }
    setChangeFailure({ text: texts[reason], offline: reason === 'unavailable' })
    if (reason === 'conflict' || reason === 'not-found') void loadWeek(shown)
  }

  const previous = shiftWeek(shown.weekYear, shown.week, -1)
  const next = shiftWeek(shown.weekYear, shown.week, 1)
  const dates = weekDatesLabel(shown.weekYear, shown.week, current)
  const isCurrentWeek = overview?.isoYear === shown.weekYear && overview?.isoWeek === shown.week
  const week = isCurrentWeek ? overview : null
  const canEdit = Boolean(week?.plan && !week.closed && master)

  function startAdding() {
    setChangeFailure(null)
    setChosen({ kind: 'add' })
  }

  return (
    <main className="app-page">
      <PageHeader
        title="Høstliste"
        context={
          isPhone ? (
            <WeekContext week={weekLabel(shown.week)} dates={dates} />
          ) : (
            <span className="hv-period" role="group" aria-label="Uge">
              <IconButton
                quiet
                icon={ChevronLeft}
                aria-label={`Vis uge ${previous.week}`}
                onClick={() => showWeek(-1)}
              />
              <span className="hv-period-label" aria-live="polite">
                {weekLabel(shown.week)} <span>{dates}</span>
              </span>
              <IconButton
                quiet
                icon={ChevronRight}
                aria-label={`Vis uge ${next.week}`}
                onClick={() => showWeek(1)}
              />
            </span>
          )
        }
        actions={
          canEdit &&
          (isPhone ? (
            <IconButton quiet icon={Plus} aria-label="Tilføj afgrøde" onClick={startAdding} />
          ) : (
            <Button icon={Plus} onClick={startAdding}>
              Tilføj afgrøde
            </Button>
          ))
        }
        controls={
          // On a phone the arrows are buttons in the row under the header, with the week they go to.
          isPhone && (
            <>
              <Button
                icon={ChevronLeft}
                aria-label={`Vis uge ${previous.week}`}
                onClick={() => showWeek(-1)}
              >
                {weekLabel(previous.week)}
              </Button>
              <span className="hv-pagehead-row-end">
                <Button aria-label={`Vis uge ${next.week}`} onClick={() => showWeek(1)}>
                  {weekLabel(next.week)}
                  <Icon icon={ChevronRight} />
                </Button>
              </span>
            </>
          )
        }
      />
      <OrganicCertNumber number={certNumber} className="app-pagehead-cert" />
      <div className="app-page-body">
        {week?.closed && (
          <Banner tone="info" icon={Lock}>
            Uge {week.isoWeek} er afsluttet og kan ikke ændres. Listen vises, som den blev sendt til
            køkkenerne.
          </Banner>
        )}
        {loadFailure && (
          <FailureBanner offline={loadFailure === 'unavailable'}>
            {loadFailureText[loadFailure]}
          </FailureBanner>
        )}
        {changeFailure && (
          <FailureBanner offline={changeFailure.offline}>{changeFailure.text}</FailureBanner>
        )}
        {(!week || !master) && !loadFailure && <Loading text="Henter høstlisten …" />}
      </div>

      {week && master && !week.plan && (
        <NoPlan
          week={week}
          previousWeek={previous.week}
          creating={creating}
          failure={createFailure}
          onCreate={() => createPlan(week.previousWeekHasPlan)}
        />
      )}
      {week?.plan && master && (
        <PlanList
          plan={week.plan}
          master={master}
          lastWeekPlan={lastWeek?.plan ?? (lastWeek ? null : undefined)}
          previousWeek={previous.week}
          chosen={chosen}
          categoryId={categoryId}
          onCategory={setCategoryId}
          onChoose={(choice) => {
            setChangeFailure(null)
            setChosen(choice)
          }}
          onAdd={startAdding}
          api={api}
          onSaved={(saved) => {
            setChangeFailure(null)
            updateItems((items) => items.map((item) => (item.id === saved.id ? saved : item)))
          }}
          onAdded={(added, crop) => {
            updateItems((items) => [...items, added])
            setChosen({ kind: 'item', id: added.id })
            showToast(`${cropLabel(crop)} er tilføjet til høstlisten for uge ${shown.week}`)
          }}
          onRemoved={(removed, crop) => {
            updateItems((items) => items.filter((item) => item.id !== removed.id))
            setChosen(NOTHING)
            showToast(`${cropLabel(crop)} er fjernet fra høstlisten for uge ${shown.week}`)
          }}
          onSaveFailed={(reason) => changeFailed(reason, saveFailureText)}
          onAddFailed={(reason) => changeFailed(reason, addFailureText)}
          onRemoveFailed={(reason) => changeFailed(reason, removeFailureText)}
        />
      )}
    </main>
  )
}

interface NoPlanProps {
  week: HarvestPlanWeek
  previousWeek: number
  creating: boolean
  failure: HarvestPlansFailure | null
  onCreate(): void
}

/**
 * A week without a plan: an open week offers to create it, as a copy of the week before if that
 * week has one (US-HL-01 AC5, AC2). A closed week only says that it has none (AC3).
 */
function NoPlan({ week, previousWeek, creating, failure, onCreate }: NoPlanProps) {
  if (week.closed) {
    return <EmptyState icon={Sprout} title={`Ingen høstliste for uge ${week.isoWeek}`} />
  }
  return (
    <EmptyState
      icon={Sprout}
      title={`Ingen høstliste for uge ${week.isoWeek} endnu`}
      action={
        <div className="app-empty-action">
          {failure && (
            <FailureBanner offline={failure === 'unavailable'}>
              {createFailureText[failure]}
            </FailureBanner>
          )}
          <Button variant="primary" large aria-busy={creating} onClick={onCreate}>
            {week.previousWeekHasPlan
              ? 'Kopiér forrige uge'
              : `Opret høstliste for uge ${week.isoWeek}`}
          </Button>
        </div>
      }
    >
      {week.previousWeekHasPlan
        ? `Afgrøder, status og mængder kopieres fra uge ${previousWeek}, så du kun skal rette det, der er anderledes.`
        : `Uge ${previousWeek} har ingen høstliste, så den nye starter tom.`}
    </EmptyState>
  )
}

interface PlanListProps {
  plan: HarvestPlan
  master: MasterData
  /** Last week's plan, `null` when it has none, `undefined` while it is not known. */
  lastWeekPlan: HarvestPlan | null | undefined
  previousWeek: number
  chosen: Chosen
  /** The category the list is narrowed to, or `ALL_CATEGORIES`. */
  categoryId: string
  onCategory(categoryId: string): void
  onChoose(chosen: Chosen): void
  onAdd(): void
  api: HarvestPlansApi
  onSaved(item: HarvestPlanItem): void
  onAdded(item: HarvestPlanItem, crop: Crop): void
  onRemoved(item: HarvestPlanItem, crop: Crop): void
  onSaveFailed(reason: HarvestPlansFailure): void
  onAddFailed(reason: HarvestPlansFailure): void
  onRemoveFailed(reason: RemoveFailure): void
}

/**
 * The plan's crops by category, and the chosen crop, or the view to add one, next to them. A filter
 * over the list narrows it to one category (US-HL-03).
 */
function PlanList({
  plan,
  master,
  lastWeekPlan,
  previousWeek,
  chosen,
  categoryId,
  onCategory,
  onChoose,
  onAdd,
  ...actions
}: PlanListProps) {
  const groups = useMemo(() => {
    const label = (item: HarvestPlanItem) => {
      const crop = master.crops.get(item.cropId)
      return crop ? cropLabel(crop) : '–'
    }
    const byLabel = (a: HarvestPlanItem, b: HarvestPlanItem) =>
      label(a).localeCompare(label(b), 'da', { sensitivity: 'base' })
    return master.categories
      .map((category) => ({
        category,
        items: plan.items
          .filter((item) => master.crops.get(item.cropId)?.categoryId === category.id)
          .sort(byLabel),
      }))
      .filter((group) => group.items.length > 0)
  }, [plan, master])

  // A category without crops this week, e.g. after moving to another week, shows them all.
  const filter = groups.some((group) => group.category.id === categoryId)
    ? categoryId
    : ALL_CATEGORIES
  const shownGroups =
    filter === ALL_CATEGORIES ? groups : groups.filter((group) => group.category.id === filter)

  function chooseCategory(next: string) {
    onCategory(next)
    // A crop outside the category closes, which also sends the stepper's waiting change (AC2).
    const open = chosen.kind === 'item' ? plan.items.find((item) => item.id === chosen.id) : null
    if (open && next !== ALL_CATEGORIES && master.crops.get(open.cropId)?.categoryId !== next) {
      onChoose(NOTHING)
    }
  }

  if (plan.items.length === 0 && chosen.kind !== 'add') {
    return (
      <EmptyState
        icon={Sprout}
        title={`Ingen afgrøder på høstlisten for uge ${plan.isoWeek}`}
        action={
          !plan.closed && (
            <Button variant="primary" large icon={Plus} onClick={onAdd}>
              Tilføj afgrøde
            </Button>
          )
        }
      >
        {!plan.closed && `Tilføj de afgrøder, der kan høstes i uge ${plan.isoWeek}.`}
      </EmptyState>
    )
  }

  const selected =
    chosen.kind === 'item' ? plan.items.find((item) => item.id === chosen.id) : undefined
  const lastWeekItem = (cropId: string) =>
    lastWeekPlan === undefined
      ? undefined
      : (lastWeekPlan?.items.find((item) => item.cropId === cropId) ?? null)

  let detail = null
  if (chosen.kind === 'add' && !plan.closed) {
    detail = (
      <AddCrop
        plan={plan}
        master={master}
        previousWeek={previousWeek}
        lastWeekItem={lastWeekItem}
        api={actions.api}
        onAdded={actions.onAdded}
        onFailed={actions.onAddFailed}
        onCancel={() => onChoose(NOTHING)}
      />
    )
  } else if (selected && plan.closed) {
    detail = <ItemDetail item={selected} master={master} />
  } else if (selected) {
    detail = (
      <EditableItem
        // A new editor per crop: switching crops sends what is waiting for the old one.
        key={selected.id}
        plan={plan}
        item={selected}
        master={master}
        previousWeek={previousWeek}
        lastWeek={lastWeekItem(selected.cropId)}
        api={actions.api}
        onSaved={actions.onSaved}
        onRemoved={actions.onRemoved}
        onSaveFailed={actions.onSaveFailed}
        onRemoveFailed={actions.onRemoveFailed}
      />
    )
  }

  return (
    <ListDetail
      listLabel="Afgrøder"
      listTop={
        groups.length > 1 && (
          <div className="app-list-top">
            <SelectButton
              label="Kategori"
              labelHidden
              value={filter}
              options={[
                { value: ALL_CATEGORIES, label: 'Alle kategorier', short: 'Alle' },
                ...groups.map(({ category, items }) => ({
                  value: category.id,
                  label: `${category.name} (${items.length})`,
                  short: category.name,
                })),
              ]}
              onChange={chooseCategory}
            />
          </div>
        )
      }
      list={
        <ul className="hv-list">
          {shownGroups.map(({ category, items }) => [
            <ListGroup key={category.id} label={category.name} count={items.length} />,
            ...items.map((item) => {
              const crop = master.crops.get(item.cropId)
              return (
                <ListRow
                  key={item.id}
                  title={crop ? cropLabel(crop) : '–'}
                  sub={<ListStatus item={item} />}
                  end={
                    harvestsNothing(item.status)
                      ? undefined
                      : quantityLabel(item, master.containers)
                  }
                  selected={item.id === selected?.id}
                  onSelect={() => onChoose({ kind: 'item', id: item.id })}
                />
              )
            }),
          ])}
        </ul>
      }
      detail={detail}
      hint={
        plan.closed
          ? 'Vælg en afgrøde for at se dens status og mængde.'
          : 'Vælg en afgrøde for at sætte dens status og mængde.'
      }
      backLabel="Alle afgrøder"
      onBack={() => onChoose(NOTHING)}
    />
  )
}

/** Line 2 of a row: "I sæson" as grey text, and only what deviates as a badge (ListRow). */
function ListStatus({ item }: { item: HarvestPlanItem }) {
  const look = statusLook[item.status]
  if (item.status === 'IN_SEASON') return <span className="hv-row-sub">{look.label}</span>
  return (
    <StatusBadge tone={look.tone} icon={look.icon}>
      {look.label}
    </StatusBadge>
  )
}

/** The item as the API takes it back: the fields the gardener sets. */
function inputOf(item: HarvestPlanItem): HarvestPlanItemInput {
  return {
    status: item.status,
    containerCount: item.containerCount,
    containerId: item.containerId,
    note: item.note,
  }
}

/** "Kål, sæson uge 36–12", or the category alone when no weeks are expected (LineHeader). */
function lineContext(master: MasterData, crop: Crop | undefined): string {
  const category = master.categories.find((candidate) => candidate.id === crop?.categoryId)
  const name = category?.name ?? '–'
  if (crop?.expectedFromWeek === undefined || crop.expectedToWeek === undefined) return name
  return `${name}, sæson uge ${crop.expectedFromWeek}–${crop.expectedToWeek}`
}

function CropHeader({ crop, master }: { crop: Crop | undefined; master: MasterData }) {
  const title = crop ? cropLabel(crop) : '–'
  return <LineHeader title={title} letter={title.charAt(0)} context={lineContext(master, crop)} />
}

interface EditableItemProps {
  plan: HarvestPlan
  item: HarvestPlanItem
  master: MasterData
  previousWeek: number
  lastWeek: HarvestPlanItem | null | undefined
  api: HarvestPlansApi
  onSaved(item: HarvestPlanItem): void
  onRemoved(item: HarvestPlanItem, crop: Crop): void
  onSaveFailed(reason: HarvestPlansFailure): void
  onRemoveFailed(reason: RemoveFailure): void
}

/**
 * A crop on an open week's plan. Every change is saved at once, a stepper tap after a short pause,
 * one request after the other, so the last change wins (US-HL-02, US-HL-03 AC2). If saving fails,
 * the values go back to what was last saved.
 */
function EditableItem(props: EditableItemProps) {
  const { plan, item, master, previousWeek, lastWeek } = props
  const crop = master.crops.get(item.cropId)
  const [value, setValue] = useState<HarvestPlanItemInput>(() => inputOf(item))
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  const saved = useRef(inputOf(item))
  const queue = useRef<Promise<void>>(Promise.resolve())
  // Raised when a save fails, so the changes waiting behind it are not sent.
  const generation = useRef(0)
  const removing = useRef(false)
  const [removeBusy, setRemoveBusy] = useState(false)
  const waiting = useRef<{ timer: number; input: HarvestPlanItemInput } | null>(null)
  // The latest props for requests that finish after a re-render, or after the editor is closed.
  const latest = useRef(props)
  useEffect(() => {
    latest.current = props
  })

  const send = useCallback(
    (input: HarvestPlanItemInput) => {
      const sentIn = generation.current
      queue.current = queue.current.then(async () => {
        // A change made before a failed one builds on it, so it is dropped with it.
        if (sentIn !== generation.current) return
        const { api, onSaved, onSaveFailed } = latest.current
        const result = await api.changeItem(plan.id, item.id, input)
        if (result.ok) {
          saved.current = inputOf(result.value)
          onSaved(result.value)
          return
        }
        generation.current += 1
        if (waiting.current) window.clearTimeout(waiting.current.timer)
        waiting.current = null
        setValue(saved.current)
        onSaveFailed(result.reason)
      })
    },
    [plan.id, item.id],
  )

  // Closing the editor, or choosing another crop, sends the stepper's waiting change at once.
  useEffect(
    () => () => {
      const pending = waiting.current
      if (!pending) return
      window.clearTimeout(pending.timer)
      waiting.current = null
      send(pending.input)
    },
    [send],
  )

  function change(next: HarvestPlanItemInput, timing: SaveTiming) {
    setValue(next)
    if (waiting.current) window.clearTimeout(waiting.current.timer)
    waiting.current = null
    if (timing === 'now') {
      send(next)
      return
    }
    const timer = window.setTimeout(() => {
      waiting.current = null
      send(next)
    }, STEPPER_PAUSE_MS)
    waiting.current = { timer, input: next }
  }

  async function remove() {
    // The button stays active (the design system avoids disabled buttons), so a second tap waits.
    if (!crop || removing.current) return
    removing.current = true
    setRemoveBusy(true)
    if (waiting.current) window.clearTimeout(waiting.current.timer)
    waiting.current = null
    await queue.current
    const result = await props.api.removeItem(plan.id, item.id)
    if (result.ok) {
      props.onRemoved(item, crop)
      return
    }
    removing.current = false
    setRemoveBusy(false)
    setConfirmingRemove(false)
    props.onRemoveFailed(result.reason)
  }

  const title = crop ? cropLabel(crop) : '–'
  return (
    <section className="app-detail" aria-label={title}>
      <CropHeader crop={crop} master={master} />
      {crop && (
        <ItemEditor
          crop={crop}
          containers={master.containers}
          week={plan.isoWeek}
          previousWeek={previousWeek}
          lastWeek={lastWeek}
          value={value}
          onChange={change}
        />
      )}
      {crop && (
        <div className="app-detail-end">
          {confirmingRemove ? (
            <div className="app-confirm" role="group" aria-label={`Fjern ${title}`}>
              <p>
                {title} bliver fjernet fra høstlisten for uge {plan.isoWeek}.
              </p>
              <span className="app-actions">
                <Button variant="danger" icon={Trash2} aria-busy={removeBusy} onClick={remove}>
                  Fjern {cropInSentence(crop)}
                </Button>
                <Button onClick={() => setConfirmingRemove(false)}>
                  Behold {cropInSentence(crop)}
                </Button>
              </span>
            </div>
          ) : (
            <Button variant="danger" icon={Trash2} onClick={() => setConfirmingRemove(true)}>
              Fjern fra høstlisten
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

interface AddCropProps {
  plan: HarvestPlan
  master: MasterData
  previousWeek: number
  lastWeekItem(cropId: string): HarvestPlanItem | null | undefined
  api: HarvestPlansApi
  onAdded(item: HarvestPlanItem, crop: Crop): void
  onFailed(reason: HarvestPlansFailure): void
  onCancel(): void
}

/**
 * Adds a crop to the plan (AC7): first the crop, among those not archived and not on the plan,
 * then its status, quantity and note with the same editor as the crops on the plan.
 */
function AddCrop({
  plan,
  master,
  previousWeek,
  lastWeekItem,
  api,
  onAdded,
  onFailed,
  onCancel,
}: AddCropProps) {
  const [query, setQuery] = useState('')
  const [crop, setCrop] = useState<Crop | null>(null)
  const [value, setValue] = useState<HarvestPlanItemInput>({ status: 'NEW' })
  const [adding, setAdding] = useState(false)

  const groups = useMemo(() => {
    const onPlan = new Set(plan.items.map((item) => item.cropId))
    const wanted = query.trim().toLocaleLowerCase('da')
    const candidates = [...master.crops.values()].filter(
      (candidate) =>
        !candidate.archived &&
        !onPlan.has(candidate.id) &&
        cropLabel(candidate).toLocaleLowerCase('da').includes(wanted),
    )
    return master.categories
      .map((category) => ({
        category,
        crops: candidates
          .filter((candidate) => candidate.categoryId === category.id)
          .sort((a, b) => cropLabel(a).localeCompare(cropLabel(b), 'da', { sensitivity: 'base' })),
      }))
      .filter((group) => group.crops.length > 0)
  }, [plan, master, query])

  function choose(candidate: Crop) {
    setCrop(candidate)
    // A crop with one container gets it at once, so the gardener only sets the number.
    const [only, ...others] = candidate.containerIds.filter((id) => master.containers.has(id))
    setValue(
      only && others.length === 0
        ? { status: 'NEW', containerId: only, containerCount: 1 }
        : { status: 'NEW' },
    )
  }

  async function add() {
    if (!crop || adding) return
    setAdding(true)
    const result = await api.addItem(plan.id, crop.id, value)
    setAdding(false)
    if (result.ok) onAdded(result.value, crop)
    else onFailed(result.reason)
  }

  if (!crop) {
    return (
      <section className="app-detail" aria-label="Tilføj afgrøde">
        <h2>Tilføj afgrøde</h2>
        <Field
          label="Søg afgrøde"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {groups.length === 0 ? (
          <p className="app-plan-hint">
            {query.trim()
              ? 'Ingen afgrøder passer til søgningen.'
              : 'Alle afgrøder står allerede på høstlisten.'}
          </p>
        ) : (
          <ul className="hv-list app-plan-candidates" aria-label="Afgrøder, der kan tilføjes">
            {groups.map(({ category, crops }) => [
              <ListGroup key={category.id} label={category.name} count={crops.length} />,
              ...crops.map((candidate) => (
                <ListRow
                  key={candidate.id}
                  title={cropLabel(candidate)}
                  sub={weeksLabel(candidate) ?? '–'}
                  selected={false}
                  onSelect={() => choose(candidate)}
                />
              )),
            ])}
          </ul>
        )}
        <div className="app-detail-end">
          <Button onClick={onCancel}>Annuller</Button>
        </div>
      </section>
    )
  }

  const title = cropLabel(crop)
  return (
    <section className="app-detail" aria-label={`Tilføj ${title}`}>
      <CropHeader crop={crop} master={master} />
      <ItemEditor
        crop={crop}
        containers={master.containers}
        week={plan.isoWeek}
        previousWeek={previousWeek}
        lastWeek={lastWeekItem(crop.id)}
        value={value}
        onChange={(next) => setValue(next)}
      />
      <div className="app-detail-end">
        <Button variant="primary" large block icon={Plus} aria-busy={adding} onClick={add}>
          Tilføj {cropInSentence(crop)}
        </Button>
        <Button onClick={() => setCrop(null)}>Vælg en anden afgrøde</Button>
      </div>
    </section>
  )
}

/** The chosen crop in a closed week, with its status, quantity and note as text (US-HL-01 AC3). */
function ItemDetail({ item, master }: { item: HarvestPlanItem; master: MasterData }) {
  const crop = master.crops.get(item.cropId)
  const title = crop ? cropLabel(crop) : '–'
  const look = statusLook[item.status]
  return (
    <section className="app-detail" aria-label={title}>
      <CropHeader crop={crop} master={master} />
      <dl className="app-facts">
        <div>
          <dt>Status</dt>
          <dd>
            <StatusBadge tone={look.tone} icon={look.icon}>
              {look.label}
            </StatusBadge>
          </dd>
        </div>
        <div>
          <dt>Mængde</dt>
          <dd>{quantityLabel(item, master.containers)}</dd>
        </div>
        <div>
          <dt>Note til køkkenet</dt>
          <dd>{item.note ?? '–'}</dd>
        </div>
      </dl>
    </section>
  )
}
