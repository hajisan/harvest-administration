import { ChevronDown, Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useIsPhone } from '../shell/useIsPhone'
import { Icon, type Glyph } from './Icon'
import { handleMenuKeys, menuItems } from './menuKeys'
import { Presence } from './Presence'

interface Item {
  label: string
  /** Before the label, as in Vejning's add menu (Menu in the design system). */
  icon?: Glyph
  onSelect(): void
}

interface Props {
  /** "Ny": the button's text on an iPad and its aria-label on a phone. */
  label: string
  items: readonly Item[]
}

/**
 * One "+ Ny" button that opens a small menu, when a page can add more than one kind of thing (the
 * add menu in Menu in the design system). On a phone the button is a plus IconButton.
 */
export function AddMenu({ label, items }: Props) {
  const isPhone = useIsPhone()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLUListElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (open) menuItems(menu.current)[0]?.focus()
  }, [open])

  function close() {
    setOpen(false)
    button.current?.focus()
  }

  return (
    <div className="hv-menu-wrap app-menu-end">
      <button
        ref={button}
        type="button"
        className={isPhone ? 'hv-icon-btn hv-icon-btn-quiet' : 'hv-btn'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={isPhone ? label : undefined}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        <Icon icon={Plus} />
        {!isPhone && (
          <>
            {label}
            <Icon icon={ChevronDown} />
          </>
        )}
      </button>
      <Presence>
        {open && (
          <>
            <div className="hv-menu-scrim" aria-hidden="true" onClick={close} />
            <ul
              ref={menu}
              id={menuId}
              className="hv-menu"
              role="menu"
              aria-label={label}
              onKeyDown={(event) => handleMenuKeys(event, menu.current, close)}
            >
              {items.map((item) => (
                <li key={item.label} role="none">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false)
                      item.onSelect()
                    }}
                  >
                    {item.icon && <Icon icon={item.icon} />}
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Presence>
    </div>
  )
}
