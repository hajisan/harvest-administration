import { KeyRound, LogOut } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import type { CurrentUser } from '../auth/authApi'
import { openedFrom } from '../auth/passwordPage'
import { allRoles, roleLabels } from '../auth/roleLabels'
import { paths } from '../auth/startPage'
import { Icon } from '../ui/Icon'
import { handleMenuKeys, menuItems } from '../ui/menuKeys'
import { initials } from './initials'
import { Presence } from '../ui/Presence'

interface Props {
  user: CurrentUser
  onLogOut(): void
}

/**
 * The user's initials at the right end of the top bar, opening a menu with their name, roles,
 * "Skift adgangskode" (US-AU-05) and "Log ud" (ProfileMenu in the design system).
 */
export function ProfileMenu({ user, onLogOut }: Props) {
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const roles = allRoles
    .filter((role) => user.roles.includes(role))
    .map((role) => roleLabels[role])
    .join(', ')

  useEffect(() => {
    if (!open) return
    menuItems(menu.current)[0]?.focus()
    function closeOnOutsidePress(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePress)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePress)
  }, [open])

  function close() {
    setOpen(false)
    button.current?.focus()
  }

  return (
    <div className="app-profile" ref={wrapper}>
      <button
        ref={button}
        type="button"
        className="hv-avatar"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Profil: ${user.name}`}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        {initials(user.name)}
      </button>
      <Presence>
        {open && (
          <div
            ref={menu}
            id={menuId}
            className="hv-pmenu"
            role="menu"
            aria-label="Profil"
            onKeyDown={(event) => handleMenuKeys(event, menu.current, close)}
          >
            <div className="hv-pmenu-head">
              <span className="hv-avatar" aria-hidden="true">
                {initials(user.name)}
              </span>
              <div className="app-profile-who">
                <b>{user.name}</b>
                <span>{roles}</span>
              </div>
            </div>
            <Link
              role="menuitem"
              to={paths.changePassword}
              state={openedFrom(location)}
              onClick={() => setOpen(false)}
            >
              <Icon icon={KeyRound} />
              Skift adgangskode
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onLogOut()
              }}
            >
              <Icon icon={LogOut} />
              Log ud
            </button>
          </div>
        )}
      </Presence>
    </div>
  )
}
