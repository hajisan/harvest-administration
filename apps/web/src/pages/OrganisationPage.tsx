import { useEffect, useState, type FormEvent } from 'react'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import { failureText } from '../organisation/failureText'
import { OrganicCertNumber } from '../organisation/OrganicCertNumber'
import {
  MAX_CERT_NUMBER_LENGTH,
  organisationApi as defaultApi,
  type Organisation,
  type OrganisationApi,
} from '../organisation/organisationApi'

interface Props {
  /** Replaced in tests. */
  api?: OrganisationApi
}

/** Administration: the farm's own details, so far its organic certification number (US-MD-05). */
export function OrganisationPage({ api = defaultApi }: Props) {
  const { sessionEnded } = useAuth()
  const [organisation, setOrganisation] = useState<Organisation | null>(null)
  const [loadFailure, setLoadFailure] = useState<CommonFailure | null>(null)
  const [certNumber, setCertNumber] = useState('')
  const [saveFailure, setSaveFailure] = useState<CommonFailure | null>(null)
  const [saved, setSaved] = useState(false)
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
    setSaved(false)
    setSaveFailure(null)
    const result = await api.changeOrganicCertNumber(certNumber)
    setSaving(false)
    if (result.ok) {
      setOrganisation(result.value)
      setCertNumber(result.value.organicCertNumber ?? '')
      setSaved(true)
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else setSaveFailure(result.reason)
  }

  return (
    <section aria-labelledby="organisation-heading">
      <h2 id="organisation-heading">Organisation</h2>
      {loadFailure && (
        <p role="alert" className="alert">
          {failureText[loadFailure]}
        </p>
      )}
      {!loadFailure && !organisation && <p className="loading">Indlæser …</p>}
      {organisation && (
        <form
          onSubmit={handleSubmit}
          className="form panel"
          aria-label="Gårdens oplysninger"
          noValidate
        >
          <h3>{organisation.name}</h3>
          <label className="field">
            <span id="cert-number-label">Økologinummer</span>
            <input
              name="organicCertNumber"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={MAX_CERT_NUMBER_LENGTH}
              aria-invalid={saveFailure === 'invalid'}
              aria-labelledby="cert-number-label"
              aria-describedby="cert-number-help"
              value={certNumber}
              onChange={(event) => {
                setCertNumber(event.target.value)
                setSaved(false)
              }}
            />
            <small id="cert-number-help">
              Vises på høstlisten, høstopgørelsen og månedsopgørelsen. Lad feltet stå tomt for at
              fjerne nummeret.
            </small>
          </label>
          {saveFailure && (
            <p role="alert" className="alert">
              {failureText[saveFailure]}
            </p>
          )}
          {saved && (
            <p role="status" className="notice">
              {organisation.organicCertNumber
                ? 'Økologinummeret er gemt.'
                : 'Økologinummeret er fjernet.'}
            </p>
          )}
          <OrganicCertNumber number={organisation.organicCertNumber} />
          <div className="actions">
            <button type="submit" className="button button-primary" disabled={saving}>
              {saving ? 'Gemmer …' : 'Gem'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
