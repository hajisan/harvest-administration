/*
 * Start pages per role. They are placeholders until the stories that fill them are built
 * (today's harvest and weighing, orders, administration).
 */

export function GardenerStartPage() {
  return (
    <main>
      <h1>Dagens høst</h1>
      <p>Her kommer dagens høst og vejning.</p>
    </main>
  )
}

export function KitchenStartPage() {
  return (
    <main>
      <h1>Bestillinger</h1>
      <p>Her kommer jeres bestillinger og prislisten.</p>
    </main>
  )
}

export function AdminStartPage() {
  return (
    <main>
      <h1>Administration</h1>
      <p>Her kommer brugere og indstillinger.</p>
    </main>
  )
}

export function NoRolePage() {
  return (
    <main>
      <h1>Ingen adgang</h1>
      <p>Din bruger har ingen rolle endnu. Kontakt en administrator.</p>
    </main>
  )
}
