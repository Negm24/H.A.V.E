import { ErrorPage, PageLoadFailure, errorKind } from '@have/shared/brand'
import { Navigate, Outlet, createBrowserRouter, useLocation, useNavigate, useOutletContext, useRouteError } from 'react-router-dom'
import { useSession } from './providers'
import { HubLayout, AuthLayout } from '../layouts/HubLayout'
import { LoginPage } from '../features/auth/pages/LoginPage'
import { SignupPage } from '../features/auth/pages/SignupPage'
import { RecoveryPage } from '../features/auth/pages/RecoveryPage'
import { DashboardPage } from '../features/account/pages/DashboardPage'
import { ProfilePage } from '../features/account/pages/ProfilePage'
import { TerminalLoginPage } from '../features/terminal-login/pages/TerminalLoginPage'
import { CategoriesPage } from '../features/catalogue/pages/CategoriesPage'
import { ProductsPage } from '../features/catalogue/pages/ProductsPage'
import { SearchPage } from '../features/catalogue/pages/SearchPage'
import { ProductDetailPage } from '../features/catalogue/pages/ProductDetailPage'
import { TerminalsPage } from '../features/catalogue/pages/TerminalsPage'
import { useHubCatalogue } from '../features/catalogue/hooks/use-catalogue'
import { CheckoutPage } from '../features/orders/pages/CheckoutPage'
import { OrderHistoryPage } from '../features/orders/pages/OrderHistoryPage'
import { OrderDetailPage } from '../features/orders/pages/OrderDetailPage'
import { SavedCardsPage } from '../features/payments/pages/SavedCardsPage'
import { PrescriptionsPage, PrescriptionDetailPage } from '../features/prescriptions/pages/PrescriptionsPage'

function PublicOnly() { const { status } = useSession(); return status === 'authenticated' ? <Navigate to="/dashboard" replace /> : <Outlet /> }
function CustomerOnly() {
  const { status } = useSession(), location = useLocation(), mode = useOutletContext()
  return status === 'authenticated' ? <Outlet context={mode} /> : <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />
}
function CollectionTerminalOnly() { const { terminal } = useHubCatalogue(); return terminal ? <Outlet /> : <Navigate to="/browse" replace /> }
function RouteError() {
  const kind = errorKind(useRouteError())
  return <PageLoadFailure app="hub" kind={kind} />
}

function NotFound() {
  const navigate = useNavigate()
  return <ErrorPage app="hub" kind="missing" recover={() => navigate('/', { replace: true })} />
}

export const router = createBrowserRouter([{ element: <HubLayout />, errorElement: <RouteError />, children: [
  { index: true, element: <Navigate to="/dashboard" replace /> },
  { element: <PublicOnly />, children: [
    { path: 'login', element: <LoginPage /> },
    { element: <AuthLayout />, children: [
      { path: 'signup', element: <SignupPage /> }, { path: 'forgot-pin', element: <RecoveryPage /> },
    ] },
  ] },
  { element: <CustomerOnly />, children: [
    { path: 'prescriptions', element: <PrescriptionsPage /> },
    { path: 'prescriptions/:prescriptionId', element: <PrescriptionDetailPage /> },
    { path: 'dashboard', element: <DashboardPage /> }, { path: 'profile', element: <ProfilePage /> }, { path: 'terminal-login', element: <TerminalLoginPage /> },
    { path: 'browse', element: <TerminalsPage /> },
    { element: <CollectionTerminalOnly />, children: [
      { path: 'browse/categories', element: <CategoriesPage /> }, { path: 'browse/categories/:categoryId', element: <ProductsPage /> },
      { path: 'browse/search', element: <SearchPage /> }, { path: 'browse/products/:productId', element: <ProductDetailPage /> },
      { path: 'checkout', element: <CheckoutPage /> },
    ] },
    { path: 'orders', element: <OrderHistoryPage /> }, { path: 'orders/:orderId', element: <OrderDetailPage /> }, { path: 'payment-methods', element: <SavedCardsPage /> },
  ] },
] }, { path: '*', element: <NotFound /> }])
