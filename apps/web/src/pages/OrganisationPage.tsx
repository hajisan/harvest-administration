import { useEffect, useState, type FormEvent } from 'react'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import { DeliveryFeeSettings } from '../deliveryfees/DeliveryFeeSettings'
import type { DeliveryFeesApi } from '../deliveryfees/deliveryFeesApi'
import { failureText } from '../organisation/failureText'
import { OrganicCertNumber } from '../organisation/OrganicCertNumber'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Loading } from '../ui/Loading'
import { PageHeader } from '../ui/PageHeader'
import { useToast } from '../ui/toastContext'
import {
  MAX_CERT_NUMBER_LENGTH,
  organisationApi as defaultApi,
  type Organisation,
  type OrganisationApi,
} from '../organisation/organisationApi'

interface Props {
  /** Replaced in tests. */
  api?: OrganisationApi
  deliveryFeesApi?: DeliveryFeesApi
  /** Today as an ISO date. Replaced in tests. */
  today?: string
}

/**
 * Administration: the farm's own details, its organic certification number (US-MD-05) and the
 * delivery fee's amount (US-PR-07).
 */
export function OrganisationPage({ api = defaultApi, deliveryFeesApi, today }: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const [organisation, setOrganisation] = useState<Organisation | null>(null)
  const [loadFailure, setLoadFailure] = useState<CommonFailure | null>(null)
  const [certNumber, setCertNumber] = useState('')
  const [saveFailure, setSaveFailure] = useState<CommonFailure | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    api.own().then((result) => {
      if (cancelled) return
      if (result.ok) {
        setOrganisation(result.value)
        setCertNumber(result.value.organicCertNumber ?? '')
      } else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setLoadFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, sessionEnded])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setSaveFailure(null)
    const result = await api.changeOrganicCertNumber(certNumber)
    setSaving(false)
    if (result.ok) {
      setOrganisation(result.value)
      setCertNumber(result.value.organicCertNumber ?? '')
      showToast(
        result.value.organicCertNumber ? 'Økologinummeret er gemt' : 'Økologinummeret er fjernet',
      )
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else setSaveFailure(result.reason)
  }

  return (
    <section aria-labelledby="organisation-heading" className="app-settings-page">
      <PageHeader level={2} id="organisation-heading" title="Organisation" />
      {loadFailure && (
        <FailureBanner offline={loadFailure === 'unavailable'}>
          {failureText[loadFailure]}
        </FailureBanner>
      )}
      {!loadFailure && !organisation && <Loading text="Henter gårdens oplysninger …" rows={1} />}
      {organisation && (
        <form
          onSubmit={handleSubmit}
          className="app-form app-card app-settings-form"
          aria-label="Gårdens oplysninger"
          noValidate
        >
          <h3 className="title-2">{organisation.name}</h3>
          <Field
            label="Økologinummer"
            hint="Vises på høstlisten, høstopgørelsen og månedsopgørelsen. Lad feltet stå tomt for at fjerne nummeret."
            name="organicCertNumber"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={MAX_CERT_NUMBER_LENGTH}
            error={saveFailure === 'invalid' ? failureText.invalid : null}
            value={certNumber}
            onChange={(event) => setCertNumber(event.target.value)}
          />
          {saveFailure && saveFailure !== 'invalid' && (
            <FailureBanner offline={saveFailure === 'unavailable'}>
              {failureText[saveFailure]}
            </FailureBanner>
          )}
          <OrganicCertNumber number={organisation.organicCertNumber} />
          <span className="app-actions">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Gemmer …' : 'Gem økologinummer'}
            </Button>
          </span>
        </form>
      )}
      {organisation && <DeliveryFeeSettings api={deliveryFeesApi} today={today} />}
    </section>
  )
}
