import { Scale } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import {
  containersApi as defaultContainersApi,
  type Container,
  type ContainersApi,
} from '../containers/containersApi'
import { cropsApi as defaultCropsApi, type Crop, type CropsApi } from '../crops/cropsApi'
import { byCropLabel, cropInSentence, cropLabel } from '../crops/cropText'
import {
  customersApi as defaultCustomersApi,
  type Customer,
  type CustomersApi,
} from '../customers/customersApi'
import { todayIso } from '../prices/priceText'
import { AddMenu } from '../ui/AddMenu'
import { FailureBanner } from '../ui/Banner'
import { CustomerTag } from '../ui/CustomerTag'
import { EmptyState } from '../ui/EmptyState'
import { ListGroup, ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { DayContext, PageHeader } from '../ui/PageHeader'
import { useToast } from '../ui/toastContext'
import { useIsPhone } from '../shell/useIsPhone'
import { NewWeighingSheet, type DirectLine } from '../weighing/NewWeighingSheet'
import { WeighingLine } from '../weighing/WeighingLine'
import { gramsLabel, loadFailureText } from '../weighing/weighingText'
import {
  weighingsApi as defaultWeighingsApi,
  type Weighing,
  type WeighingsApi,
} from '../weighing/weighingsApi'
import { dayLabel, weekLabel } from '../weeks/dateText'
import { isoWeekOf, parseIsoDay } from '../weeks/weeks'

interface Props {
  /** Replaced in tests. */
  api?: WeighingsApi
  cropsApi?: CropsApi
  customersApi?: CustomersApi
  containersApi?: ContainersApi
  /** Today on the device as an ISO date. Replaced in tests. */
  today?: string
}

interface MasterData {
  crops: Crop[]
  customers: Customer[]
  containers: Container[]
}

/**
 * Vejning (US-VE-01): the gardener weighs what was harvested, in known containers whose tare is
 * subtracted. Until orders and today's harvest exist (US-BE-01, US-VE-04), everything is weighed as
 * "Ny vejning uden bestilling", and the list shows what has been weighed today.
 */
export function WeighingPage({
  api = defaultWeighingsApi,
  cropsApi = defaultCropsApi,
  customersApi = defaultCustomersApi,
  containersApi = defaultContainersApi,
  today,
}: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const isPhone = useIsPhone()
  const day = useMemo(() => today ?? todayIso(), [today])
  const current = useMemo(() => parseIsoDay(day), [day])
  const [master, setMaster] = useState<MasterData | null>(null)
  const [weighed, setWeighed] = useState<Weighing[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<CommonFailure | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [line, setLine] = useState<DirectLine | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      cropsApi.listCrops(false),
      customersApi.list(),
      containersApi.list(),
      api.onDay(day),
    ]).then(([crops, customers, containers, weighings]) => {
      if (cancelled) return
      if (crops.ok && customers.ok && containers.ok && weighings.ok) {
        setMaster({
          crops: [...crops.value].sort(byCropLabel),
          customers: customers.value,
          containers: containers.value,
        })
        setWeighed(weighings.value)
        return
      }
      const failed = [crops, customers, containers, weighings].find((result) => !result.ok)
      const reason = failed && !failed.ok ? failed.reason : null
      if (reason === 'session-ended') sessionEnded('session-ended')
      // The lists never answer 409, so a name conflict cannot occur here.
      else if (reason && reason !== 'name-taken') setLoadFailure(reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, cropsApi, customersApi, containersApi, day, sessionEnded])

  const crops = useMemo(() => new Map(master?.crops.map((crop) => [crop.id, crop])), [master])
  const customers = useMemo(
    () => new Map(master?.customers.map((customer) => [customer.id, customer])),
    [master],
  )
  const lineCrop = line && crops.get(line.cropId)
  const lineCustomer = line && customers.get(line.customerId)

  function saved(weighing: Weighing) {
    const crop = crops.get(weighing.cropId)
    const customer = customers.get(weighing.customerId)
    const missingPrice = weighing.priceStatus === 'MISSING' ? ', mangler pris' : ''
    showToast(
      `${gramsLabel(weighing.netGrams)} ${crop ? cropInSentence(crop) : ''} til ${customer?.name ?? ''} er gemt${missingPrice}`,
    )
    setWeighed((earlier) => [weighing, ...(earlier ?? [])])
    setLine(null)
  }

  const ready = master && weighed
  const canWeigh = ready && master.crops.length > 0 && master.customers.length > 0
  return (
    <main className="app-page">
      <PageHeader
        title="Vejning"
        context={<DayContext day={dayLabel(current)} week={weekLabel(isoWeekOf(current).week)} />}
        actions={
          canWeigh && (
            <AddMenu
              label="Tilføj"
              items={[{ label: 'Ny vejning uden bestilling', onSelect: () => setChoosing(true) }]}
            />
          )
        }
      />
      <div className="app-page-body">
        {loadFailure && (
          <FailureBanner offline={loadFailure === 'unavailable'}>
            {loadFailureText[loadFailure]}
          </FailureBanner>
        )}
        {!ready && !loadFailure && <Loading text="Henter dagens vejninger …" />}
        {ready && !canWeigh && (
          <EmptyState icon={Scale} title="Der er intet at veje til endnu">
            Vejning kræver afgrøder og kunder. En administrator opretter dem under Indstillinger.
          </EmptyState>
        )}
      </div>

      {canWeigh && (
        <div className="app-weigh" data-line={line && !isPhone ? 'true' : 'false'}>
          <section className="app-split-list" aria-label="Vejninger">
            <ul className="hv-list">
              <ListGroup label="Vejet i dag" count={weighed.length} />
              {weighed.length === 0 && (
                <li className="app-list-empty">Ingen vejninger i dag endnu.</li>
              )}
              {weighed.map((weighing) => {
                const crop = crops.get(weighing.cropId)
                const customer = customers.get(weighing.customerId)
                return (
                  <ListRow
                    key={weighing.id}
                    title={crop ? cropLabel(crop) : '–'}
                    sub={customer ? <CustomerTag name={customer.name} /> : '–'}
                    end={gramsLabel(weighing.netGrams)}
                  />
                )
              })}
            </ul>
          </section>
          {lineCrop && lineCustomer ? (
            <WeighingLine
              key={`${lineCrop.id}-${lineCustomer.id}`}
              crop={lineCrop}
              customer={lineCustomer}
              containers={master.containers}
              day={day}
              isPhone={isPhone}
              api={api}
              onSaved={saved}
              onClose={() => setLine(null)}
              onSessionEnded={() => sessionEnded('session-ended')}
            />
          ) : (
            !isPhone && (
              <p className="app-split-hint app-weigh-hint">
                Tryk på Tilføj for at veje noget, der ikke er bestilt.
              </p>
            )
          )}
        </div>
      )}

      {choosing && master && (
        <NewWeighingSheet
          crops={master.crops}
          customers={master.customers}
          onStart={(chosen) => {
            setChoosing(false)
            setLine(chosen)
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </main>
  )
}
