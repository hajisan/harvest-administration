import { KeyRound, WifiOff } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { PasswordChangeForm } from '../auth/PasswordChangeForm'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Stalks } from '../ui/Stalks'

/**
 * A user who logged in with a temporary password from an administrator chooses their own before
 * they can continue (US-AU-03). `RequireOwnPassword` shows it and sends the user on afterwards.
 */
export function ChooseOwnPasswordPage() {
  const { logOut } = useAuth()
  const [logoutFailed, setLogoutFailed] = useState(false)

  async function handleLogout() {
    setLogoutFailed(false)
    try {
      await logOut()
    } catch {
      // The session may still be alive on the server, so the user must not think they are out.
      setLogoutFailed(true)
    }
  }

  return (
    <main className="app-login">
      <div className="app-login-card">
        <Stalks />
        <h1 className="title-2">Vælg din egen adgangskode</h1>
        <Banner tone="info" icon={KeyRound}>
          Du er logget ind med en midlertidig adgangskode. Vælg en ny, som kun du kender, før du
          fortsætter.
        </Banner>
        <PasswordChangeForm
          name="Vælg adgangskode"
          currentLabel="Midlertidig"
          current="midlertidige"
          actions={(submitting) => (
            <>
              {logoutFailed && (
                <Banner tone="danger" icon={WifiOff}>
                  Du blev ikke logget ud, fordi der ikke er forbindelse til serveren. Prøv igen.
                </Banner>
              )}
              <Button type="submit" variant="primary" large block disabled={submitting}>
                {submitting ? 'Gemmer …' : 'Gem og fortsæt'}
              </Button>
              <Button block onClick={handleLogout}>
                Log ud
              </Button>
            </>
          )}
        />
      </div>
    </main>
  )
}
