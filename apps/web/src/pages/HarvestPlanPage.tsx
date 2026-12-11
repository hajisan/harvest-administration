import { ChevronLeft, ChevronRight, Lock, Sprout } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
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
import { cropLabel } from '../crops/cropText'
import { createFailureText, loadFailureText } from '../harvestplans/failureText'
import {
  harvestPlansApi as defaultHarvestPlansApi,
  type HarvestPlan,
  type HarvestPlanItem,
  type HarvestPlansApi,
  type HarvestPlansFailure,
  type HarvestPlanWeek,
} from '../harvestplans/harvestPlansApi'
import { harvestsNothing, quantityLabel, statusLook } from '../harvestplans/planText'
import { OrganicCertNumber } from '../organisation/OrganicCertNumber'
import {
  organisationApi as defaultOrganisationApi,
  type OrganisationApi,
} from '../organisation/organisationApi'
import { Banner, FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { IconButton } from '../ui/IconButton'
import { LineHeader } from '../ui/LineHeader'
import { ListDetail } from '../ui/ListDetail'
import { ListGroup, ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { PageHeader, WeekContext } from '../ui/PageHeader'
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

/**
 * The week's harvest plan (US-HL-01). It opens on the current week, and the arrows go to the
 * weeks before and after. A week without a plan offers to create it as a copy of the week before,
 * and a closed week is read-only. Setting status and quantity per crop comes with US-HL-02, so the
 * chosen crop is shown as text in every week until then.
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
  const [loadFailure, setLoadFailure] = useState<HarvestPlansFailure | null>(null)
  const [createFailure, setCreateFailure] = useState<HarvestPlansFailure | null>(null)
  const [creating, setCreating] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)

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

  const loadWeek = useCallback(
    async (week: ShownWeek) => {
      const result = await api.week(week.weekYear, week.week)
      if (result.ok) {
        setOverview(result.value)
        setLoadFailure(null)
      } else failed(result.reason, setLoadFailure)
    },
    [api, failed],
  )

  useEffect(() => {
    let cancelled = false
    api.week(shown.weekYear, shown.week).then((result) => {
      if (cancelled) return
      if (result.ok) {
        setOverview(result.value)
        setLoadFailure(null)
      } else failed(result.reason, setLoadFailure)
    })
    return () => {
      cancelled = true
    }
  }, [api, shown, failed])

  function showWeek(weeks: number) {
    setShown(shiftWeek(shown.weekYear, shown.week, weeks))
    setOverview(null)
    setSelectedId(null)
    setCreateFailure(null)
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

  const previousWeek = shiftWeek(shown.weekYear, shown.week, -1).week
  const dates = weekDatesLabel(shown.weekYear, shown.week, current)
  const previousButton = (
    <IconButton
      quiet
      icon={ChevronLeft}
      aria-label={`Vis uge ${previousWeek}`}
      onClick={() => showWeek(-1)}
    />
  )
  const nextButton = (
    <IconButton
      quiet
      icon={ChevronRight}
      aria-label={`Vis uge ${shiftWeek(shown.weekYear, shown.week, 1).week}`}
      onClick={() => showWeek(1)}
    />
  )
  const isCurrentWeek = overview?.isoYear === shown.weekYear && overview?.isoWeek === shown.week
  const week = isCurrentWeek ? overview : null

  return (
    <main className="app-page">
      <PageHeader
        title="Høstliste"
        phone={isPhone}
        context={
          isPhone ? (
            <WeekContext week={weekLabel(shown.week)} dates={dates} />
          ) : (
            <span className="hv-period" role="group" aria-label="Uge">
              {previousButton}
              <span className="hv-period-label" aria-live="polite">
                {weekLabel(shown.week)} <span>{dates}</span>
              </span>
              {nextButton}
            </span>
          )
        }
        actions={
          // On a phone the week goes on line 2, and the arrows are the header's two icon buttons.
          isPhone && (
            <>
              {previousButton}
              {nextButton}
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
        {(!week || !master) && !loadFailure && <Loading text="Henter høstlisten …" />}
      </div>

      {week && master && !week.plan && (
        <NoPlan
          week={week}
          previousWeek={previousWeek}
          creating={creating}
          failure={createFailure}
          onCreate={() => createPlan(week.previousWeekHasPlan)}
        />
      )}
      {week && master && week.plan && (
        <PlanList
          plan={week.plan}
          master={master}
          selectedId={selectedId}
          onSelect={setSelectedId}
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
 * week has one (AC5, AC2). A closed week only says that it has none (AC3).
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
  selectedId: string | null
  onSelect(id: string | null): void
}

/** The plan's crops by category, and the chosen crop's status and quantity as text. */
function PlanList({ plan, master, selectedId, onSelect }: PlanListProps) {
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

  if (plan.items.length === 0) {
    return (
      <EmptyState icon={Sprout} title={`Ingen afgrøder på høstlisten for uge ${plan.isoWeek}`}>
        Status og mængde pr. afgrøde sættes i en senere version.
      </EmptyState>
    )
  }

  const selected = plan.items.find((item) => item.id === selectedId)
  return (
    <ListDetail
      listLabel="Afgrøder"
      list={
        <ul className="hv-list">
          {groups.map(({ category, items }) => [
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
                  selected={item.id === selectedId}
                  onSelect={() => onSelect(item.id)}
                />
              )
            }),
          ])}
        </ul>
      }
      detail={selected && <ItemDetail item={selected} master={master} />}
      hint="Vælg en afgrøde for at se dens status og mængde."
      backLabel="Alle afgrøder"
      onBack={() => onSelect(null)}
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

/** The chosen crop with its status and quantity shown as text. */
function ItemDetail({ item, master }: { item: HarvestPlanItem; master: MasterData }) {
  const crop = master.crops.get(item.cropId)
  const title = crop ? cropLabel(crop) : '–'
  const category = master.categories.find((candidate) => candidate.id === crop?.categoryId)
  const look = statusLook[item.status]
  return (
    <section className="app-detail" aria-label={title}>
      <LineHeader
        title={title}
        letter={title.charAt(0)}
        context={lineContext(category?.name, crop)}
      />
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
      </dl>
    </section>
  )
}

/** "Kål, sæson uge 36–12", or the category alone when no weeks are expected (LineHeader). */
function lineContext(category: string | undefined, crop: Crop | undefined): string {
  const name = category ?? '–'
  if (crop?.expectedFromWeek === undefined || crop.expectedToWeek === undefined) return name
  return `${name}, sæson uge ${crop.expectedFromWeek}–${crop.expectedToWeek}`
}
