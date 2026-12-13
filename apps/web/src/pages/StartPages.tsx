import { ClipboardList, LockKeyhole } from 'lucide-react'
import { EmptyState } from '../ui/EmptyState'
import { DayContext, PageHeader } from '../ui/PageHeader'
import { dayLabel, weekLabel } from '../weeks/dateText'
import { isoWeekOf, today } from '../weeks/weeks'

/*
 * Start pages per role. They are placeholders until the stories that fill them are built
 * (today's harvest). They say so instead of pretending to be empty.
 */

export function GardenerStartPage() {
  const day = today()
  return (
    <main className="app-page">
      <PageHeader
        title="Dagens høst"
        context={<DayContext day={dayLabel(day)} week={weekLabel(isoWeekOf(day).week)} />}
      />
      <EmptyState icon={ClipboardList} title="Dagens høst kommer i en senere version">
        Her kommer køkkenernes bestillinger til i dag og vejningen.
      </EmptyState>
    </main>
  )
}

export function NoRolePage() {
  return (
    <main className="app-page">
      <PageHeader title="Ingen adgang" />
      <EmptyState icon={LockKeyhole} title="Din bruger har ingen rolle endnu">
        En administrator giver dig en rolle under Indstillinger, Brugere.
      </EmptyState>
    </main>
  )
}
