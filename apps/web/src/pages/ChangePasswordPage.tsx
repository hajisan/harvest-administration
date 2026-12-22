import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { PasswordChangeForm } from '../auth/PasswordChangeForm'
import { cameFrom } from '../auth/passwordPage'
import { startPageFor } from '../auth/startPage'
import { Button } from '../ui/Button'
import { PageHeader } from '../ui/PageHeader'
import { useToast } from '../ui/toastContext'

/**
 * A user changes their own password (US-AU-05). It opens from the profile menu on every page, and
 * both the change and «Annuller» lead back to the page it was opened from.
 */
export function ChangePasswordPage() {
  const { user } = useAuth()
  const { state } = useLocation()
  const navigate = useNavigate()
  const showToast = useToast()

  if (!user) return null
  const back = cameFrom(state) ?? startPageFor(user.roles)

  function handleChanged(leftPage: boolean) {
    showToast('Adgangskoden er skiftet, og dine andre enheder er logget ud')
    if (!leftPage) navigate(back, { replace: true })
  }

  return (
    <main className="app-page">
      <PageHeader title="Skift adgangskode" />
      <div className="app-page-body">
        <PasswordChangeForm
          name="Skift adgangskode"
          currentLabel="Nuværende"
          current="nuværende"
          className="app-card app-settings-form"
          onChanged={handleChanged}
          note={<p className="app-form-hint">Du bliver logget ud på dine andre enheder.</p>}
          actions={(submitting) => (
            <span className="app-actions">
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Gemmer …' : 'Skift adgangskode'}
              </Button>
              <Button disabled={submitting} onClick={() => navigate(back, { replace: true })}>
                Annuller
              </Button>
            </span>
          )}
        />
      </div>
    </main>
  )
}
