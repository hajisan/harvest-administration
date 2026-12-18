import { NavLink } from 'react-router'
import { paths } from '../auth/startPage'

/**
 * «Overblik», «Månedsopgørelse» and «Høstopgørelse» under the page header (US-OV-01, US-MO-01,
 * US-OV-05). The style guide has no component for them, so they follow the boards Overblik and
 * Maanedsopgoerelse.
 */
export function OverviewTabs() {
  return (
    <nav className="app-subtabs" aria-label="Overblik">
      <NavLink to={paths.overview} end className="app-subtab">
        Overblik
      </NavLink>
      <NavLink to={paths.monthlyStatement} className="app-subtab">
        Månedsopgørelse
      </NavLink>
      <NavLink to={paths.harvestRecord} className="app-subtab">
        Høstopgørelse
      </NavLink>
    </nav>
  )
}
