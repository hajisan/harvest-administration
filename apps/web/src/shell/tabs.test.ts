import { describe, expect, it } from 'vitest'
import type { Role } from '../auth/authApi'
import { phoneTabsFor, tabsFor } from './tabs'

function labels(tabs: { label: string }[]) {
  return tabs.map((tab) => tab.label)
}

describe('tabs on an iPad', () => {
  it.each<[Role[], string[]]>([
    [['GARDENER'], ['Høstliste', 'Dagens høst', 'Vejning', 'Priser']],
    [['KITCHEN'], ['Bestilling']],
    [['ADMIN'], ['Priser', 'Overblik']],
    [
      ['GARDENER', 'ADMIN'],
      ['Høstliste', 'Dagens høst', 'Vejning', 'Priser', 'Overblik'],
    ],
    [
      ['KITCHEN', 'ADMIN'],
      ['Bestilling', 'Priser', 'Overblik'],
    ],
    [[], []],
  ])('%j sees %j', (roles, expected) => {
    expect(labels(tabsFor(roles))).toEqual(expected)
  })
})

describe('tabs on a phone', () => {
  it.each<[Role[], string[]]>([
    [['GARDENER'], ['Høstliste', 'Dagens høst', 'Vejning', 'Priser']],
    [
      ['GARDENER', 'ADMIN'],
      ['Høstliste', 'Dagens høst', 'Vejning', 'Priser'],
    ],
    [
      ['GARDENER', 'KITCHEN', 'ADMIN'],
      ['Høstliste', 'Dagens høst', 'Vejning', 'Priser'],
    ],
    [['KITCHEN'], ['Bestilling']],
    [['KITCHEN', 'ADMIN'], ['Bestilling']],
    [['ADMIN'], ['Priser', 'Overblik']],
    [[], []],
  ])('%j sees only one role’s tabs: %j', (roles, expected) => {
    expect(labels(phoneTabsFor(roles))).toEqual(expected)
  })
})
