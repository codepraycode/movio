import { Navigate, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { DriversTab } from '../components/fleet/DriversTab'
import { UnitsTab } from '../components/fleet/UnitsTab'
import { VehiclesTab } from '../components/fleet/VehiclesTab'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { Card, Page } from '../components/ui/Page'
import { LoadingRows } from '../components/ui/States'
import { Tabs } from '../components/ui/Tabs'
import { useFleetData } from '../hooks/useFleetData'
import { useFleetEditing } from '../hooks/useFleetEditing'
import { useQueryParam } from '../hooks/useQueryParam'

// 'cards' was a tab until 3 Dec 2026; card work now lives on a unit's own screen,
// so an old link falls back to the first tab.
const FLEET_TABS = ['units', 'vehicles', 'drivers'] as const

export default function Fleet() {
    const [params] = useSearchParams()
    const [tab, setTab] = useQueryParam('tab', FLEET_TABS)
    const { data, error, refresh } = useFleetData()
    const editing = useFleetEditing(data, refresh)

    // A card reading used to be addressed as /fleet?unit=<id>&session=<id>. It now lives on
    // the unit's own screen, so an old link (or a reload of one) is sent there.
    const readingUnit = params.get('unit')
    if (readingUnit) {
        const session = params.get('session')
        return (
            <Navigate
                to={`/fleet/units/${readingUnit}?tab=cards${session ? `&session=${session}` : ''}`}
                replace
            />
        )
    }

    const waiting = data?.devices.filter((d) => d.status === 'pending').length ?? 0

    return (
        <Page
            title="Fleet"
            description="TapTrace units, the vehicles they ride in, and who drives them."
            action={
                tab === 'vehicles' && (
                    <Button
                        variant="outlined"
                        icon={Plus}
                        onClick={editing.addVehicle}
                        disabled={!data}
                    >
                        Add vehicle
                    </Button>
                )
            }
        >
            <Tabs
                label="Fleet sections"
                value={tab}
                onChange={setTab}
                tabs={[
                    // The count on Units is the number waiting for an admin.
                    { value: 'units', label: 'TapTrace units', count: waiting },
                    { value: 'vehicles', label: 'Vehicles' },
                    { value: 'drivers', label: 'Drivers' },
                ]}
            />

            {error && <Banner>{error}</Banner>}

            {!data ? (
                !error && (
                    <Card>
                        <LoadingRows />
                    </Card>
                )
            ) : tab === 'units' ? (
                <UnitsTab devices={data.devices} vehicles={data.vehicles} fleet={data.fleet} />
            ) : tab === 'vehicles' ? (
                <VehiclesTab
                    vehicles={data.vehicles}
                    devices={data.devices}
                    fleet={data.fleet}
                    busyId={editing.busyId}
                    onEdit={editing.editVehicle}
                    onToggleActive={editing.toggleActive}
                />
            ) : (
                <DriversTab
                    drivers={data.drivers}
                    vehicles={data.vehicles}
                    devices={data.devices}
                    fleet={data.fleet}
                    onEditVehicle={editing.editVehicle}
                />
            )}

            {editing.dialogs}
        </Page>
    )
}
