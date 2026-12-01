import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

// Only admins should ever reach this dashboard - a valid JWT without is_admin
// is treated the same as no JWT. (The backend enforces this again on every call.)
// This check happens synchronously during render, so a protected page's own
// data-fetching effects never get a chance to fire before the redirect -
// see docs/MovIO_Manual_Test_Plan.md DASH-07 ("no data leaks in network tab").
export function ProtectedRoute() {
    const { isAuthenticated, isAdmin } = useAuth()

    if (!isAuthenticated || !isAdmin) {
        return <Navigate to="/login" replace />
    }

    return <Outlet />
}

// For the Admins page, inside ProtectedRoute. Other admins are sent to the start page.
export function SuperAdminRoute() {
    const { user } = useAuth()

    return user?.is_super_admin ? <Outlet /> : <Navigate to="/" replace />
}
