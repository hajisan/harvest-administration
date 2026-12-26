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
import { ChooseOwnPasswordPage } from './pages/ChooseOwnPasswordPage'
import { ContainersPage } from './pages/ContainersPage'
import { CropGroupsPage } from './pages/CropGroupsPage'
import { CropsPage } from './pages/CropsPage'
import { CustomersPage } from './pages/CustomersPage'
import { HarvestPlanPage } from './pages/HarvestPlanPage'
import { LoginPage } from './pages/LoginPage'
import { OrganisationPage } from './pages/OrganisationPage'
import { OverviewPage } from './pages/OverviewPage'
import { MonthlyStatementPage } from './pages/MonthlyStatementPage'
import { HarvestRecordPage } from './pages/HarvestRecordPage'
import { NewPricePeriodPage } from './pages/NewPricePeriodPage'
import { PricesPage } from './pages/PricesPage'
import { NoRolePage } from './pages/StartPages'
import { TodaysHarvestPage } from './pages/TodaysHarvestPage'
import { OrderPage } from './pages/OrderPage'
import { SeasonsPage } from './pages/SeasonsPage'
import { UsersPage } from './pages/UsersPage'
import { WeighingPage } from './pages/WeighingPage'
import type { UsersApi } from './users/usersApi'
import type { ContainersApi } from './containers/containersApi'
import type { CropsApi } from './crops/cropsApi'
import type { CustomersApi } from './customers/customersApi'
import type { SeasonsApi } from './seasons/seasonsApi'
import type { OrganisationApi } from './organisation/organisationApi'
import type { PricesApi } from './prices/pricesApi'
import type { CustomerPricesApi } from './prices/customerPricesApi'
import type { HarvestPlansApi } from './harvestplans/harvestPlansApi'
import type { WeighingsApi } from './weighing/weighingsApi'
import type { OrdersApi } from './orders/ordersApi'
import type { TodaysHarvestApi } from './todaysharvest/todaysHarvestApi'
import type { OverviewApi } from './overview/overviewApi'
import type { HarvestRecordApi } from './overview/harvestRecordApi'
import type { StatementsApi } from './statements/statementsApi'
import type { DeliveryFeesApi } from './deliveryfees/deliveryFeesApi'
import type { UnweighedLinesApi } from './unweighedlines/unweighedLinesApi'
import { deviceStore, type DeviceStore } from './offline/deviceStore'
import { DeviceStoreContext } from './offline/DeviceStoreContext'
import { DraftsProvider } from './offline/DraftsProvider'
import { WeighingQueueProvider } from './offline/WeighingQueueProvider'
import { Loading } from './ui/Loading'

interface Props {
  /** Replaced in tests. */
  authApi?: AuthApi
  usersApi?: UsersApi
  containersApi?: ContainersApi
  cropsApi?: CropsApi
  customersApi?: CustomersApi
  seasonsApi?: SeasonsApi
  organisationApi?: OrganisationApi
  pricesApi?: PricesApi
  customerPricesApi?: CustomerPricesApi
  /** The year the seasons page shows first. */
  seasonsYear?: number
  /** Today as an ISO date on the price list. */
  pricesToday?: string
  harvestPlansApi?: HarvestPlansApi
  /** Today as an ISO date on the harvest plan. */
  harvestPlanToday?: string
  weighingsApi?: WeighingsApi
  /** Today on the device as an ISO date on Vejning. */
  weighingToday?: string
  ordersApi?: OrdersApi
  /** Today as an ISO date on Bestilling. */
  orderToday?: string
  todaysHarvestApi?: TodaysHarvestApi
  /** Today on the device as an ISO date on Dagens høst. */
  todaysHarvestToday?: string
  overviewApi?: OverviewApi
  harvestRecordApi?: HarvestRecordApi
  /** Today as an ISO date on Overblik, Månedsopgørelse and Høstopgørelse. */
  overviewToday?: string
  statementsApi?: StatementsApi
  deliveryFeesApi?: DeliveryFeesApi
  unweighedLinesApi?: UnweighedLinesApi
  /** Today as an ISO date in the organisation settings. */
  organisationToday?: string
  /** What the device keeps for the offline queue (US-OF-02). */
  store?: DeviceStore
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
  pricesApi,
  customerPricesApi,
  pricesToday,
  harvestPlansApi,
  harvestPlanToday,
  weighingsApi,
  weighingToday,
  ordersApi,
  orderToday,
  todaysHarvestApi,
  todaysHarvestToday,
  overviewApi,
  harvestRecordApi,
  overviewToday,
  statementsApi,
  deliveryFeesApi,
  unweighedLinesApi,
  organisationToday,
  store = deviceStore,
}: Props) {
  return (
    <DeviceStoreContext value={store}>
      <AuthProvider api={authApi}>
        <WeighingQueueProvider
          authApi={authApi}
          weighingsApi={weighingsApi}
          todaysHarvestApi={todaysHarvestApi}
        >
          <DraftsProvider>
            <Routes>
              <Route path={paths.login} element={<LoginPage />} />
              <Route element={<RequireLogin />}>
                <Route element={<RequireOwnPassword choosePage={<ChooseOwnPasswordPage />} />}>
                  <Route element={<AppLayout organisationApi={organisationApi} />}>
                    {page(paths.changePassword, <ChangePasswordPage />)}
                    {page(
                      paths.harvestPlan,
                      <HarvestPlanPage
                        api={harvestPlansApi}
                        cropsApi={cropsApi}
                        containersApi={containersApi}
                        organisationApi={organisationApi}
                        today={harvestPlanToday}
                      />,
                    )}
                    {page(
                      paths.gardener,
                      <TodaysHarvestPage
                        api={todaysHarvestApi}
                        cropsApi={cropsApi}
                        customersApi={customersApi}
                        containersApi={containersApi}
                        today={todaysHarvestToday}
                      />,
                    )}
                    {page(
                      paths.weighing,
                      <WeighingPage
                        api={weighingsApi}
                        harvestApi={todaysHarvestApi}
                        cropsApi={cropsApi}
                        customersApi={customersApi}
                        containersApi={containersApi}
                        pricesApi={pricesApi}
                        customerPricesApi={customerPricesApi}
                        deliveryFeesApi={deliveryFeesApi}
                        unweighedLinesApi={unweighedLinesApi}
                        today={weighingToday}
                      />,
                    )}
                    {page(
                      paths.kitchen,
                      <OrderPage
                        api={ordersApi}
                        cropsApi={cropsApi}
                        containersApi={containersApi}
                        customersApi={customersApi}
                        today={orderToday}
                      />,
                    )}
                    {page(
                      paths.prices,
                      <PricesPage
                        api={pricesApi}
                        customerPricesApi={customerPricesApi}
                        cropsApi={cropsApi}
                        customersApi={customersApi}
                        weighingsApi={weighingsApi}
                        today={pricesToday}
                      />,
                    )}
                    {page(
                      paths.newPricePeriod,
                      <NewPricePeriodPage
                        api={pricesApi}
                        cropsApi={cropsApi}
                        today={pricesToday}
                      />,
                    )}
                    {page(
                      paths.overview,
                      <OverviewPage
                        api={overviewApi}
                        weighingsApi={weighingsApi}
                        pricesApi={pricesApi}
                        customerPricesApi={customerPricesApi}
                        cropsApi={cropsApi}
                        customersApi={customersApi}
                        organisationApi={organisationApi}
                        today={overviewToday}
                      />,
                    )}
                    {page(
                      paths.monthlyStatement,
                      <MonthlyStatementPage
                        api={statementsApi}
                        deliveryFeesApi={deliveryFeesApi}
                        unweighedLinesApi={unweighedLinesApi}
                        overviewApi={overviewApi}
                        weighingsApi={weighingsApi}
                        pricesApi={pricesApi}
                        customerPricesApi={customerPricesApi}
                        cropsApi={cropsApi}
                        customersApi={customersApi}
                        today={overviewToday}
                      />,
                    )}
                    {page(
                      paths.harvestRecord,
                      <HarvestRecordPage api={harvestRecordApi} today={overviewToday} />,
                    )}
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
                        <OrganisationPage
                          api={organisationApi}
                          deliveryFeesApi={deliveryFeesApi}
                          today={organisationToday}
                        />
                      </AdminLayout>,
                    )}
                    {page(paths.noRole, <NoRolePage />)}
                  </Route>
                </Route>
              </Route>
              <Route path="*" element={<Home />} />
            </Routes>
          </DraftsProvider>
        </WeighingQueueProvider>
      </AuthProvider>
    </DeviceStoreContext>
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
  if (user === undefined) return <Loading text="Tjekker, om du er logget ind …" rows={0} />
  return <Navigate to={user ? landingPageFor(user) : paths.login} replace />
}
