import { LockKeyhole } from 'lucide-react'
import { EmptyState } from '../ui/EmptyState'
import { PageHeader } from '../ui/PageHeader'

/** The page for a user without a role. The roles' start pages are their own pages. */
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
