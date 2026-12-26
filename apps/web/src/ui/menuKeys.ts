import type { KeyboardEvent } from 'react'

/** The items of an open menu, in order. */
export function menuItems(menu: HTMLElement | null): HTMLElement[] {
  return menu ? Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')) : []
}

/** Esc closes the menu, and the arrow keys move between its items, wrapping at the ends. */
export function handleMenuKeys(
  event: KeyboardEvent<HTMLElement>,
  menu: HTMLElement | null,
  close: () => void,
) {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const items = menuItems(menu)
  const current = items.indexOf(document.activeElement as HTMLElement)
  const step = event.key === 'ArrowDown' ? 1 : -1
  items[(current + step + items.length) % items.length]?.focus()
}
