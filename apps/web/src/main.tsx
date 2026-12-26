import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
// Tokens first, then the design system's components, then the app's own layout.
import './styles/tokens.css'
import './styles/components.css'
import './index.css'
import App from './App'

/**
 * A data router with one route for the whole app, whose own routes stay in `App`. The data router is
 * what lets Vejning warn before the gardener leaves with harvested lines not weighed (US-VE-04 AC3).
 */
const router = createBrowserRouter([{ path: '*', Component: App }])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
