import { Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from './routes/ProtectedRoute'
import { DashboardLayout } from './components/layout/DashboardLayout'
import Login from './pages/Login'
import ControlRoom from './pages/ControlRoom'
import Fleet from './pages/Fleet'
import Unit from './pages/Unit'
import Analytics from './pages/Analytics'
import People from './pages/People'
import Replays from './pages/Replays'
import Sustainability from './pages/Sustainability'
import Settings from './pages/Settings'
import Simulator from './pages/Simulator'
import ChecksGuide from './pages/ChecksGuide'

// Addresses from before the screens were combined into modules, kept for bookmarks.
const MOVED: [from: string, to: string][] = [
    ['/trips', '/?view=trips'],
    ['/complaints', '/?view=complaints'],
    ['/routes', '/?view=routes'],
    ['/vehicles', '/fleet'],
    ['/devices', '/fleet'],
    ['/driver-assignment', '/fleet'],
    ['/reports/ridership', '/analytics'],
    ['/admins', '/settings?tab=access'],
]

function App() {
    return (
        <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<ProtectedRoute />}>
                <Route element={<DashboardLayout />}>
                    <Route path="/" element={<ControlRoom />} />
                    <Route path="/fleet" element={<Fleet />} />
                    <Route path="/fleet/units/:deviceId" element={<Unit />} />
                    <Route path="/fleet/checks-guide" element={<ChecksGuide />} />
                    <Route path="/analytics" element={<Analytics />} />
                    <Route path="/people" element={<People />} />
                    <Route path="/replays" element={<Replays />} />
                    <Route path="/sustainability" element={<Sustainability />} />
                    <Route path="/settings" element={<Settings />} />
                    <Route path="/simulator" element={<Simulator />} />
                    {MOVED.map(([from, to]) => (
                        <Route key={from} path={from} element={<Navigate to={to} replace />} />
                    ))}
                </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    )
}

export default App
