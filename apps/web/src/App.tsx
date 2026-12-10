import type { ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import type { AuthApi } from './auth/authApi'
import { useAuth } from './auth/AuthContext'
import { AuthProvider } from './auth/AuthProvider'
import { RequireLogin } from './auth/RequireLogin'
import { RequireOwnPassword } from './auth/RequireOwnPassword'
import type { ProtectedPath } from './auth/pageAccess'
import { RequireRole } from './auth/RequireRole'
import { landingPageFor, paths } from './auth/startPage'
import { AdminLayout } from './pages/AdminLayout'
import { AppLayout } from './pages/AppLayout'
import { ChangePasswordPage } from './pages/ChangePasswordPage'
import { ContainersPage } from './pages/ContainersPage'
import { CropGroupsPage } from './pages/CropGroupsPage'
import { CropsPage } from './pages/CropsPage'
import { CustomersPage } from './pages/CustomersPage'
import { LoginPage } from './pages/LoginPage'
import { OrganisationPage } from './pages/OrganisationPage'
import { GardenerStartPage, KitchenStartPage, NoRolePage } from './pages/StartPages'
import { SeasonsPage } from './pages/SeasonsPage'
import { UsersPage } from './pages/UsersPage'
import type { UsersApi } from './users/usersApi'
import type { ContainersApi } from './containers/containersApi'
import type { CropsApi } from './crops/cropsApi'
import type { CustomersApi } from './customers/customersApi'
import type { SeasonsApi } from './seasons/seasonsApi'
import type { OrganisationApi } from './organisation/organisationApi'

interface Props {
  /** Replaced in tests. */
  authApi?: AuthApi
  usersApi?: UsersApi
  containersApi?: ContainersApi
  cropsApi?: CropsApi
  customersApi?: CustomersApi
  seasonsApi?: SeasonsApi
  organisationApi?: OrganisationApi
  /** The year the seasons page shows first. */
  seasonsYear?: number
}

export default function App({
  authApi,
  usersApi,
  containersApi,
  cropsApi,
  customersApi,
  seasonsApi,
  seasonsYear,
  organisationApi,
}: Props) {
  return (
    <AuthProvider api={authApi}>
      <Routes>
        <Route path={paths.login} element={<LoginPage />} />
        <Route element={<RequireLogin />}>
          {page(paths.changePassword, <ChangePasswordPage />)}
          <Route element={<RequireOwnPassword />}>
            <Route element={<AppLayout />}>
              {page(paths.gardener, <GardenerStartPage />)}
              {page(paths.kitchen, <KitchenStartPage />)}
              {page(
                paths.admin,
                <AdminLayout>
                  <UsersPage api={usersApi} customersApi={customersApi} />
                </AdminLayout>,
              )}
              {page(
                paths.crops,
                <AdminLayout>
                  <CropsPage api={cropsApi} containersApi={containersApi} />
                </AdminLayout>,
              )}
              {page(
                paths.cropGroups,
                <AdminLayout>
                  <CropGroupsPage api={cropsApi} />
                </AdminLayout>,
              )}
              {page(
                paths.customers,
                <AdminLayout>
                  <CustomersPage api={customersApi} />
                </AdminLayout>,
              )}
              {page(
                paths.containers,
                <AdminLayout>
                  <ContainersPage api={containersApi} />
                </AdminLayout>,
              )}
              {page(
                paths.seasons,
                <AdminLayout>
                  <SeasonsPage api={seasonsApi} initialYear={seasonsYear} />
                </AdminLayout>,
              )}
              {page(
                paths.organisation,
                <AdminLayout>
                  <OrganisationPage api={organisationApi} />
                </AdminLayout>,
              )}
              {page(paths.noRole, <NoRolePage />)}
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Home />} />
      </Routes>
    </AuthProvider>
  )
}

/** A page behind login, guarded by its rule in `pageAccess`. */
function page(path: ProtectedPath, element: ReactNode) {
  return (
    <Route key={path} element={<RequireRole page={path} />}>
      <Route path={path} element={element} />
    </Route>
  )
}

/** `/` and unknown paths: where the user belongs when logged in, otherwise login. */
function Home() {
  const { user } = useAuth()
  if (user === undefined) return <p className="loading">Indlæser …</p>
  return <Navigate to={user ? landingPageFor(user) : paths.login} replace />
}
