import { LogOut } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { CurrentUser } from '../auth/authApi'
import { allRoles, roleLabels } from '../auth/roleLabels'
import { Icon } from '../ui/Icon'
import { initials } from './initials'

interface Props {
  user: CurrentUser
  onLogOut(): void
}

/**
 * The user's initials at the right end of the top bar, opening a menu with their name, roles and
 * "Log ud" (ProfileMenu in the design system). "Skift adgangskode" joins it with US-AU-05.
 */
export function ProfileMenu({ user, onLogOut }: Props) {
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

  function handleMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = menuItems(menu.current)
    const current = items.indexOf(document.activeElement as HTMLElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(current + step + items.length) % items.length]?.focus()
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
      {open && (
        <div
          ref={menu}
          id={menuId}
          className="hv-pmenu"
          role="menu"
          aria-label="Profil"
          onKeyDown={handleMenuKey}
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
    </div>
  )
}

function menuItems(menu: HTMLElement | null): HTMLElement[] {
  return menu ? Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')) : []
}
