import { CircleX, LockKeyhole, TriangleAlert, WifiOff, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Outlet, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { paths } from '../auth/startPage'
import { useQueueState, useWeighingQueue } from '../offline/QueueContext'
import {
  organisationApi as defaultOrganisationApi,
  type OrganisationApi,
} from '../organisation/organisationApi'
import { BottomNav } from '../shell/BottomNav'
import { ShellNoticeContext, type ShellNotice } from '../shell/shellNotice'
import { SyncStatus } from '../shell/SyncStatus'
import { phoneTabsFor, tabsFor } from '../shell/tabs'
import { TopBar } from '../shell/TopBar'
import { useIsPhone } from '../shell/useIsPhone'
import { Banner } from '../ui/Banner'
import { Dialog } from '../ui/Dialog'
import { IconButton } from '../ui/IconButton'
import { Presence } from '../ui/Presence'
import { ToastProvider } from '../ui/Toast'
import { haltedText, loggedOutText, notSentText, notSentTitle } from '../weighing/queuedText'

interface Props {
  /** Replaced in tests. */
  organisationApi?: OrganisationApi
}

/**
 * The app shell around every page behind login (docs/design/navigation.md): the top bar with the
 * farm's name, the tabs of the user's roles on an iPad, the bottom navigation on a phone, and the
 * toast the pages confirm their changes in. It also tells about the offline queue (US-OF-02), which
 * works whichever page is open: whether everything is sent, why nothing is, and that the session
 * has ended.
 */
export function AppLayout({ organisationApi = defaultOrganisationApi }: Props) {
  const { user, logOut, sessionEnded } = useAuth()
  const queue = useWeighingQueue()
  const { loaded, own, connected, halted } = useQueueState()
  const navigate = useNavigate()
  const isPhone = useIsPhone()
  const [organisationName, setOrganisationName] = useState('')
  const [logoutFailed, setLogoutFailed] = useState(false)
  const [logoutAsked, setLogoutAsked] = useState(false)
  const [notice, setNotice] = useState<ShellNotice | null>(null)

  // Opened without a connection the name could not be read, so it is read when there is one.
  const nameKnown = organisationName !== ''
  useEffect(() => {
    if (nameKnown || !connected) return
    let current = true
    organisationApi.own().then((result) => {
      // The name only labels the top bar. Without it every page still works, so a failed read
      // leaves the space empty instead of covering the page with an error.
      if (current && result.ok) setOrganisationName(result.value.name)
    })
    return () => {
      current = false
    }
  }, [organisationApi, nameKnown, connected])

  if (!user) return null

  /**
   * Weighings on the device are sent before the session ends, because only this user can send them
   * (US-OF-02). If some cannot be, the user decides.
   */
  async function askToLogOut() {
    if (own.length > 0) {
      await queue.sendNow()
      if (queue.state().entries.some((entry) => entry.owner.id === user?.id)) {
        setLogoutAsked(true)
        return
      }
    }
    await handleLogout()
  }

  async function handleLogout() {
    setLogoutAsked(false)
    setLogoutFailed(false)
    try {
      await logOut()
    } catch {
      // The session may still be alive on the server, so the user must not think they are out.
      setLogoutFailed(true)
    }
  }

  function sendNow() {
    void queue.sendNow()
    if (own.length > 0) navigate(paths.weighing)
  }

  const phoneTabs = phoneTabsFor(user.roles)
  return (
    <div
      className={
        isPhone && phoneTabs.length > 0 ? 'app-shell app-shell-with-bottomnav' : 'app-shell'
      }
    >
      <TopBar
        user={user}
        organisationName={organisationName}
        tabs={isPhone ? [] : tabsFor(user.roles)}
        onLogOut={() => void askToLogOut()}
        status={
          loaded &&
          user.roles.includes('GARDENER') && (
            <SyncStatus
              connected={connected}
              waiting={own.length}
              isPhone={isPhone}
              onSelect={sendNow}
            />
          )
        }
      />
      {logoutFailed && (
        <div className="app-shell-banner">
          <Banner tone="danger" icon={WifiOff}>
            Du blev ikke logget ud, fordi der ikke er forbindelse til serveren. Prøv igen.
          </Banner>
        </div>
      )}
      {halted && halted !== 'session-ended' && (
        <div className="app-shell-banner">
          <Banner tone="danger" icon={CircleX}>
            {haltedText[halted]}
          </Banner>
        </div>
      )}
      {notice && (
        <div className="app-shell-banner">
          <Banner
            tone="danger"
            icon={notice.offline ? WifiOff : CircleX}
            action={
              <IconButton icon={X} aria-label="Luk besked" quiet onClick={() => setNotice(null)} />
            }
          >
            {notice.text}
          </Banner>
        </div>
      )}
      <ShellNoticeContext value={setNotice}>
        <ToastProvider>
          <Outlet />
        </ToastProvider>
      </ShellNoticeContext>
      {isPhone && phoneTabs.length > 0 && <BottomNav tabs={phoneTabs} />}
      <Presence>
        {logoutAsked && own.length > 0 && halted !== 'session-ended' && (
          <Dialog
            title={notSentTitle(own.length)}
            icon={TriangleAlert}
            safe={{ label: 'Bliv logget ind', onSelect: () => setLogoutAsked(false) }}
            other={{ label: 'Log ud', onSelect: () => void handleLogout() }}
          >
            {notSentText(own.length)}
          </Dialog>
        )}
      </Presence>
      <Presence>
        {halted === 'session-ended' && (
          <Dialog
            title="Du er logget ud"
            icon={LockKeyhole}
            safe={{ label: 'Log ind igen', onSelect: () => sessionEnded('session-ended') }}
          >
            {loggedOutText(own.length)}
          </Dialog>
        )}
      </Presence>
    </div>
  )
}
