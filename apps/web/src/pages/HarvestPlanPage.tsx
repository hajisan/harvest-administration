import { ChevronLeft, ChevronRight, Lock, Plus, Sprout, Trash2, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  containersApi as defaultContainersApi,
  type ContainersApi,
} from '../containers/containersApi'
import { cropsApi as defaultCropsApi, type Crop, type CropsApi } from '../crops/cropsApi'
import { byCropLabel, cropInSentence, cropLabel } from '../crops/cropText'
import { useCropSelection } from '../crops/useCropSelection'
import { AddCrops, type MasterData } from '../harvestplans/AddCrops'
import { cropCount } from '../harvestplans/addCropsText'
import { CategoryFilter } from '../harvestplans/CategoryFilter'
import { ChangeCrops, type CropsChanged } from '../harvestplans/ChangeCrops'
import { changedText, notChangedText, notChangedTitle } from '../harvestplans/changeCropsText'
import {
  addFailureText,
  changeSeveralFailureText,
  createFailureText,
  loadFailureText,
  removeFailureText,
  saveFailureText,
} from '../harvestplans/failureText'
import {
  harvestPlansApi as defaultHarvestPlansApi,
  type AddFailure,
  type ChangeItemsFailure,
  type HarvestPlan,
  type HarvestPlanItem,
  type HarvestPlanItemChange,
  type HarvestPlansApi,
  type HarvestPlansFailure,
  type HarvestPlanWeek,
  type RemoveFailure,
} from '../harvestplans/harvestPlansApi'
import { ItemEditor, type SaveTiming } from '../harvestplans/ItemEditor'
import { ListStatus } from '../harvestplans/ListStatus'
import { harvestsNothing, quantityLabel, statusLook } from '../harvestplans/planText'
import { ALL_CATEGORIES } from '../harvestplans/plannedCategories'
import { OrganicCertNumber } from '../organisation/OrganicCertNumber'
import {
  organisationApi as defaultOrganisationApi,
  type OrganisationApi,
} from '../organisation/organisationApi'
import { Banner, FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { EmptyState } from '../ui/EmptyState'
import { Icon } from '../ui/Icon'
import { IconButton } from '../ui/IconButton'
import { LineHeader } from '../ui/LineHeader'
import { ListDetail } from '../ui/ListDetail'
import { ListGroup, ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { PageHeader, WeekContext } from '../ui/PageHeader'
import { Presence } from '../ui/Presence'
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

/**
 * What the page shows beside the plan: nothing, a crop on the plan, or the view to add crops or to
 * change several of them.
 */
type Chosen = { kind: 'none' } | { kind: 'item'; id: string } | { kind: 'add' } | { kind: 'change' }

const NOTHING: Chosen = { kind: 'none' }

/** Why saving, adding or removing a crop failed, in the words of that action. */
interface ChangeFailure {
  text: string
  offline: boolean
}

/** A stepper tap is sent after this pause, so tapping 1 → 5 is one request (US-HL-02). */
const STEPPER_PAUSE_MS = 500

/**
 * The week's harvest plan (US-HL-01, US-HL-02). It opens on the current week, and the arrows go to
 * the weeks before and after. A week without a plan offers to create it as a copy of the week
 * before. In an open week the gardener sets each crop's status, quantity and note, which are saved
 * at once, adds one or several crops together (US-HL-07), sets a status or a quantity on several at
 * once (US-HL-04), and removes crops. A closed week is read-only. The list can be narrowed to one category, so the gardener walks one section of the
 * field at a time (US-HL-03).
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
  const selection = useCropSelection()
  // The crops that were left as they were when several were changed (US-HL-04 AC2).
  const [notChanged, setNotChanged] = useState<string | null>(null)
  // The week to go to, while the gardener is asked about the crops that are chosen in this one.
  const [leavingFor, setLeavingFor] = useState<ShownWeek | null>(null)
  const changingSeveral = useRef(false)
  // The latest change to one crop, which may still be on its way when several are changed.
  const singleSave = useRef<Promise<void>>(Promise.resolve())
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

  function clearMessages() {
    setChangeFailure(null)
    setNotChanged(null)
  }

  function showWeek(week: ShownWeek) {
    setShown(week)
    setOverview(null)
    setLastWeek(null)
    setChosen(NOTHING)
    setLeavingFor(null)
    setCreateFailure(null)
    clearMessages()
  }

  /** Crops chosen in this week are asked about first. What is already being saved is not lost. */
  function goToWeek(week: ShownWeek) {
    if (chosen.kind === 'change' && selection.chosen.size > 0 && !changingSeveral.current) {
      setLeavingFor(week)
    } else showWeek(week)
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

  /** One crop opens, so its status and quantity can be set at once. Several show the list. */
  function cropsAdded(added: HarvestPlanItem[]) {
    const crops = added.flatMap((item) => master?.crops.get(item.cropId) ?? [])
    const what = crops.length === 1 && crops[0] ? cropLabel(crops[0]) : cropCount(added.length)
    showToast(`${what} er tilføjet til høstlisten for uge ${shown.week}`)
    // The gardener went to another week before the answer came: its plan is not the one added to.
    if (!isShown(shown)) return
    updateItems((items) => [...items, ...added])
    // The filter must not hide what was just added.
    if (crops.some((crop) => crop.categoryId !== categoryId)) setCategoryId(ALL_CATEGORIES)
    const [only, ...others] = added
    setChosen(only && others.length === 0 ? { kind: 'item', id: only.id } : NOTHING)
  }

  /**
   * No crops were added. The view to add them stays open with what is chosen and says why, unless
   * the week has closed. What has changed meanwhile is read again.
   */
  function addFailed({ reason, rejected }: AddFailure) {
    if (!isShown(shown) && reason !== 'session-ended') return
    if (reason === 'session-ended') sessionEnded('session-ended')
    else if (reason === 'conflict' && rejected.length === 0) {
      setChosen(NOTHING)
      changeFailed(reason, addFailureText)
    } else if (reason === 'conflict' || reason === 'not-found') void loadWeek(shown)
    const archived = rejected
      .filter((crop) => crop.reason === 'ARCHIVED')
      .map((crop) => crop.cropId)
    if (archived.length > 0) setMaster((data) => data && withArchived(data, archived))
  }

  /** Several crops were changed together. Those left as they were stay named until the next action. */
  function cropsChanged({ change, changed, notChangedCropIds }: CropsChanged) {
    if (!master) return
    const cropsOf = (ids: readonly string[]) =>
      ids.flatMap((id) => master.crops.get(id) ?? []).sort(byCropLabel)
    const changedCrops = cropsOf(changed.map((item) => item.cropId))
    showToast(changedText(changedCrops, change, master.containers))
    if (!isShown(shown)) return
    const now = new Map(changed.map((item) => [item.id, item]))
    updateItems((items) => items.map((item) => now.get(item.id) ?? item))
    const container = 'status' in change ? undefined : master.containers.get(change.containerId)
    if (container && notChangedCropIds.length > 0) {
      setNotChanged(notChangedText(cropsOf(notChangedCropIds), container))
      showTop()
    }
    setChosen(NOTHING)
  }

  /** As `addFailed`: the view stays open with what is chosen, unless the week has closed. */
  function changingFailed({ reason, removedCropIds }: ChangeItemsFailure) {
    if (!isShown(shown) && reason !== 'session-ended') return
    if (reason === 'session-ended') sessionEnded('session-ended')
    else if (reason === 'conflict' && removedCropIds.length === 0) {
      setChosen(NOTHING)
      changeFailed(reason, changeSeveralFailureText)
      showTop()
    } else if (reason === 'conflict' || reason === 'not-found') void loadWeek(shown)
  }

  const previous = shiftWeek(shown.weekYear, shown.week, -1)
  const next = shiftWeek(shown.weekYear, shown.week, 1)
  const dates = weekDatesLabel(shown.weekYear, shown.week, current)
  const isCurrentWeek = overview?.isoYear === shown.weekYear && overview?.isoWeek === shown.week
  const week = isCurrentWeek ? overview : null
  const canEdit = Boolean(week?.plan && !week.closed && master)

  function startAdding() {
    clearMessages()
    setChosen({ kind: 'add' })
  }

  function startChanging() {
    clearMessages()
    selection.clear()
    setChosen({ kind: 'change' })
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
                onClick={() => goToWeek(previous)}
              />
              <span className="hv-period-label" aria-live="polite">
                {weekLabel(shown.week)} <span>{dates}</span>
              </span>
              <IconButton
                quiet
                icon={ChevronRight}
                aria-label={`Vis uge ${next.week}`}
                onClick={() => goToWeek(next)}
              />
            </span>
          )
        }
        actions={
          canEdit &&
          chosen.kind !== 'add' &&
          chosen.kind !== 'change' &&
          (isPhone ? (
            <IconButton quiet icon={Plus} aria-label="Tilføj afgrøder" onClick={startAdding} />
          ) : (
            <Button icon={Plus} onClick={startAdding}>
              Tilføj afgrøder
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
                onClick={() => goToWeek(previous)}
              >
                {weekLabel(previous.week)}
              </Button>
              <span className="hv-pagehead-row-end">
                <Button aria-label={`Vis uge ${next.week}`} onClick={() => goToWeek(next)}>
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
        {notChanged && (
          <Banner tone="warn" icon={TriangleAlert}>
            {notChanged}
          </Banner>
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
      {week?.plan && master && chosen.kind === 'change' && !week.plan.closed && (
        <ChangeCrops
          plan={week.plan}
          master={master}
          api={api}
          selection={selection}
          categoryId={categoryId}
          onCategory={setCategoryId}
          beforeSave={() => singleSave.current}
          onSaving={(saving) => {
            changingSeveral.current = saving
          }}
          onChanged={cropsChanged}
          onFailed={changingFailed}
          onUnlinked={(cropIds, containerId) =>
            setMaster((data) => data && withoutContainer(data, cropIds, containerId))
          }
          onSessionEnded={() => sessionEnded('session-ended')}
          onCancel={() => setChosen(NOTHING)}
        />
      )}
      {week?.plan && master && (chosen.kind !== 'change' || week.plan.closed) && (
        <PlanList
          plan={week.plan}
          master={master}
          lastWeekPlan={lastWeek?.plan ?? (lastWeek ? null : undefined)}
          previousWeek={previous.week}
          chosen={chosen}
          categoryId={categoryId}
          onCategory={setCategoryId}
          onChoose={(choice) => {
            clearMessages()
            setChosen(choice)
          }}
          onAdd={startAdding}
          onChangeSeveral={startChanging}
          onSending={(saving) => {
            singleSave.current = saving
          }}
          api={api}
          onSaved={(saved) => {
            setChangeFailure(null)
            updateItems((items) => items.map((item) => (item.id === saved.id ? saved : item)))
          }}
          onAdded={cropsAdded}
          onRemoved={(removed, crop) => {
            updateItems((items) => items.filter((item) => item.id !== removed.id))
            setChosen(NOTHING)
            showToast(`${cropLabel(crop)} er fjernet fra høstlisten for uge ${shown.week}`)
          }}
          onSaveFailed={(reason) => changeFailed(reason, saveFailureText)}
          onAddFailed={addFailed}
          onRemoveFailed={(reason) => changeFailed(reason, removeFailureText)}
        />
      )}
      <Presence>
        {leavingFor && (
          <Dialog
            title={notChangedTitle(selection.chosen.size)}
            icon={TriangleAlert}
            safe={{ label: `Bliv i uge ${shown.week}`, onSelect: () => setLeavingFor(null) }}
            other={{ label: `Gå til uge ${leavingFor.week}`, onSelect: () => showWeek(leavingFor) }}
          >
            <p>Går du til en anden uge, skal afgrøderne vælges igen.</p>
          </Dialog>
        )}
      </Presence>
    </main>
  )
}

/** Crops that were archived while the page was open, so they can no longer be chosen. */
function withArchived(master: MasterData, cropIds: readonly string[]): MasterData {
  const crops = new Map(master.crops)
  for (const id of cropIds) {
    const crop = crops.get(id)
    if (crop) crops.set(id, { ...crop, archived: true })
  }
  return { ...master, crops }
}

/** The page's messages are over the list, which is often scrolled far down when several are chosen. */
function showTop() {
  window.scrollTo(0, 0)
}

/** Crops that turned out not to have the container any more (US-HL-04 AC2). */
function withoutContainer(
  master: MasterData,
  cropIds: readonly string[],
  containerId: string,
): MasterData {
  const crops = new Map(master.crops)
  for (const id of cropIds) {
    const crop = crops.get(id)
    if (crop) {
      crops.set(id, { ...crop, containerIds: crop.containerIds.filter((c) => c !== containerId) })
    }
  }
  return { ...master, crops }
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
  /** Starts choosing several crops to change (US-HL-04). */
  onChangeSeveral(): void
  /** Called with every change to one crop, resolved when it is answered. */
  onSending(saving: Promise<void>): void
  api: HarvestPlansApi
  onSaved(item: HarvestPlanItem): void
  onAdded(items: HarvestPlanItem[]): void
  onRemoved(item: HarvestPlanItem, crop: Crop): void
  onSaveFailed(reason: HarvestPlansFailure): void
  onAddFailed(failure: AddFailure): void
  onRemoveFailed(reason: RemoveFailure): void
}

/**
 * The plan's crops by category with the chosen crop next to them, or the view to add crops
 * (US-HL-07). A filter over the list narrows it to one category (US-HL-03).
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
  onChangeSeveral,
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

  if (chosen.kind === 'add' && !plan.closed) {
    return (
      <AddCrops
        plan={plan}
        master={master}
        api={actions.api}
        onAdded={actions.onAdded}
        onFailed={actions.onAddFailed}
        onCancel={() => onChoose(NOTHING)}
      />
    )
  }

  if (plan.items.length === 0) {
    return (
      <EmptyState
        icon={Sprout}
        title={`Ingen afgrøder på høstlisten for uge ${plan.isoWeek}`}
        action={
          !plan.closed && (
            <Button variant="primary" large icon={Plus} onClick={onAdd}>
              Tilføj afgrøder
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
  if (selected && plan.closed) {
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
        onSending={actions.onSending}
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
        (groups.length > 1 || !plan.closed) && (
          <div className="app-list-top app-list-top-row">
            {groups.length > 1 && (
              <CategoryFilter
                categories={groups.map(({ category, items }) => ({
                  category,
                  count: items.length,
                }))}
                value={filter}
                onChange={chooseCategory}
              />
            )}
            {!plan.closed && <Button onClick={onChangeSeveral}>Vælg flere</Button>}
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

/** The item with a change that is not saved yet, as the API will save it: an empty note is none. */
function withChange(item: HarvestPlanItem, change: HarvestPlanItemChange): HarvestPlanItem {
  const changed = { ...item, ...change }
  return { ...changed, note: changed.note || undefined }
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
  onSending(saving: Promise<void>): void
  onSaved(item: HarvestPlanItem): void
  onRemoved(item: HarvestPlanItem, crop: Crop): void
  onSaveFailed(reason: HarvestPlansFailure): void
  onRemoveFailed(reason: RemoveFailure): void
}

/**
 * A crop on an open week's plan. Every change is saved at once, a stepper tap after a short pause,
 * one request after the other, so the last change wins (US-HL-02, US-HL-03 AC2). Only what was changed
 * is sent (#175). The screen shows the item as last saved, which may hold another gardener's change,
 * with the changes that are not answered yet on top. If saving fails, those are dropped, so the
 * values go back to what was last saved.
 */
function EditableItem(props: EditableItemProps) {
  const { plan, item, master, previousWeek, lastWeek } = props
  const crop = master.crops.get(item.cropId)
  const [unanswered, setUnanswered] = useState<HarvestPlanItemChange[]>([])
  const value = unanswered.reduce(withChange, item)
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  const queue = useRef<Promise<void>>(Promise.resolve())
  // Raised when a save fails, so the changes waiting behind it are not sent.
  const generation = useRef(0)
  const removing = useRef(false)
  const [removeBusy, setRemoveBusy] = useState(false)
  const waiting = useRef<{ timer: number; change: HarvestPlanItemChange } | null>(null)
  // The latest props for requests that finish after a re-render, or after the editor is closed.
  const latest = useRef(props)
  useEffect(() => {
    latest.current = props
  })

  const send = useCallback(
    (change: HarvestPlanItemChange) => {
      const sentIn = generation.current
      queue.current = queue.current.then(async () => {
        // A change made before a failed one builds on it, so it is dropped with it.
        if (sentIn !== generation.current) return
        const { api, onSaved, onSaveFailed } = latest.current
        const result = await api.changeItem(plan.id, item.id, change)
        if (result.ok) {
          onSaved(result.value)
          setUnanswered((changes) => changes.filter((other) => other !== change))
          return
        }
        generation.current += 1
        if (waiting.current) window.clearTimeout(waiting.current.timer)
        waiting.current = null
        setUnanswered([])
        onSaveFailed(result.reason)
      })
      latest.current.onSending(queue.current)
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
      send(pending.change)
    },
    [send],
  )

  /** Takes the stepper's waiting change, so it is not sent by its timer. */
  function takeWaiting(): HarvestPlanItemChange | undefined {
    const pending = waiting.current
    if (pending) window.clearTimeout(pending.timer)
    waiting.current = null
    return pending?.change
  }

  function change(next: HarvestPlanItemChange, timing: SaveTiming) {
    // A waiting quantity goes with the next change, so neither is lost.
    const held = takeWaiting()
    const merged = { ...held, ...next }
    setUnanswered((changes) => [...changes.filter((other) => other !== held), merged])
    if (timing === 'now') {
      send(merged)
      return
    }
    const timer = window.setTimeout(() => {
      waiting.current = null
      send(merged)
    }, STEPPER_PAUSE_MS)
    waiting.current = { timer, change: merged }
  }

  async function remove() {
    // The button stays active (the design system avoids disabled buttons), so a second tap waits.
    if (!crop || removing.current) return
    removing.current = true
    setRemoveBusy(true)
    const neverSent = takeWaiting()
    await queue.current
    const result = await props.api.removeItem(plan.id, item.id)
    if (result.ok) {
      props.onRemoved(item, crop)
      return
    }
    // The crop stays, so the screen must not show a number that was never sent.
    setUnanswered((changes) => changes.filter((other) => other !== neverSent))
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
