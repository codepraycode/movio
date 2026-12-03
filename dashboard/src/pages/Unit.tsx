import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Cpu, MapPinOff, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useFleetData, type FleetData } from '../hooks/useFleetData'
import { useFleetEditing } from '../hooks/useFleetEditing'
import { useDeviceConsole } from '../hooks/useDeviceConsole'
import { useHealthHistory } from '../hooks/useHealthHistory'
import { useNow } from '../hooks/useNow'
import { useQueryParam } from '../hooks/useQueryParam'
import { useSnackbar } from '../hooks/useSnackbar'
import { useSocketLive } from '../hooks/useSocketLive'
import { sendDeviceCommand, type TapTraceDevice } from '../lib/api'
import { UnitCards } from '../components/cards/UnitCards'
import { HardwareWarning } from '../components/fleet/HardwareWarning'
import { suggestionLabel, type CheckSuggestion } from '../components/fleet/checks'
import { UnitChecks } from '../components/fleet/UnitChecks'
import { OnlineChip, RegistrationChip, TripReadinessChip } from '../components/fleet/unit-state'
import { offCampusBy } from '../components/unit/unit-position'
import { formatDistance } from '../lib/geo'
import { StatusChip } from '../components/ui/StatusChip'
import { AttentionList } from '../components/unit/AttentionList'
import { DetailsTab } from '../components/unit/DetailsTab'
import { OverviewTab } from '../components/unit/OverviewTab'
import { unitIssues } from '../components/unit/unit-issues'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { Card, Page } from '../components/ui/Page'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { Tabs } from '../components/ui/Tabs'

const UNIT_TABS = ['overview', 'cards', 'checks', 'details'] as const

const BackLink = () => (
    <Link
        to="/fleet?tab=units"
        className="text-primary -ml-2 inline-flex h-10 items-center gap-1.5 rounded-full px-2 text-sm font-medium hover:underline"
    >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        TapTrace units
    </Link>
)

// One TapTrace unit on a screen of its own: live state, its card service, remote checks
// and details. Opened from Fleet > TapTrace units (/fleet/units/:deviceId).
export default function Unit() {
    const { deviceId } = useParams()
    const { data, error, refresh } = useFleetData()
    const editing = useFleetEditing(data, refresh)
    const device = data?.devices.find((d) => d.device_id === deviceId)

    if (!data || !device) {
        return (
            <Page title="TapTrace unit" description="Loading the unit…" back={<BackLink />}>
                {error && <Banner>{error}</Banner>}
                {!data ? (
                    !error && (
                        <Card>
                            <LoadingRows />
                        </Card>
                    )
                ) : (
                    <Card>
                        <EmptyState icon={Cpu} title="Unit not found">
                            It may have been removed from the list, or the link is wrong.
                        </EmptyState>
                    </Card>
                )}
            </Page>
        )
    }

    // Keyed by the unit so its trend history never carries over to another unit.
    return (
        <UnitScreen
            key={device.device_id}
            device={device}
            data={data}
            error={error}
            editing={editing}
        />
    )
}

function UnitScreen({
    device,
    data,
    error,
    editing,
}: {
    device: TapTraceDevice
    data: FleetData
    error: string | null
    editing: ReturnType<typeof useFleetEditing>
}) {
    const samples = useHealthHistory(device)
    const now = useNow()
    const live = useSocketLive()
    const [tabParam, setTab] = useQueryParam('tab', UNIT_TABS)

    const registered = device.status === 'registered'
    // A unit that is not registered has nothing to show but its details.
    const tab = registered ? tabParam : 'details'
    const vehicle = data.vehicles.find((v) => v.vehicle_id === device.vehicle_id)
    const fleet = data.fleet.find((f) => f.device_id === device.device_id)
    // The unit's commands, shared by the suggestions above and the Checks tab.
    const unitConsole = useDeviceConsole(device.device_id, registered)
    const issues = unitIssues(device, fleet, now, samples)
    const offCampus = offCampusBy(fleet)
    const suggested = issues.flatMap((i) => i.suggest ?? [])
    const showSnackbar = useSnackbar()
    const [runningKey, setRunningKey] = useState<string | null>(null)

    // A suggested check goes straight to the unit, then the Checks tab opens so the admin
    // can watch what it answers. The server decides if it is allowed (it may still refuse).
    async function runSuggestion(s: CheckSuggestion) {
        setRunningKey(`${s.command}${s.minutes ?? ''}`)
        try {
            await sendDeviceCommand(device.device_id, s.command, s.minutes)
            showSnackbar(`${suggestionLabel(s)} sent to ${device.device_code}.`)
            setTab('checks')
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Could not send that.', 'error')
        } finally {
            setRunningKey(null)
        }
    }
    const busy = editing.busyId === device.device_id
    const reportsHealth = !!device.health_at

    return (
        <Page
            title={device.device_code}
            description={
                vehicle
                    ? `${vehicle.plate_number} · ${vehicle.driver_name ?? 'no driver'}`
                    : 'Not fitted to a vehicle'
            }
            back={<BackLink />}
            action={
                <Button
                    variant={registered ? 'tonal' : 'filled'}
                    onClick={() => editing.manageUnit(device)}
                >
                    {registered
                        ? 'Manage'
                        : device.status === 'pending'
                          ? 'Set up'
                          : 'Register again'}
                </Button>
            }
        >
            <div className="flex flex-wrap items-center gap-2">
                <RegistrationChip status={device.status} />
                {registered && <OnlineChip online={device.online} reportsHealth={reportsHealth} />}
                <TripReadinessChip device={device} fleet={fleet} />
                {offCampus !== null && (
                    <StatusChip tone="warning" icon={MapPinOff}>
                        Off campus · {formatDistance(offCampus)}
                    </StatusChip>
                )}
                <span
                    className="text-on-surface-variant ml-auto flex items-center gap-1.5 text-xs"
                    title={
                        live
                            ? 'Updates arrive the moment the unit reports'
                            : 'The live connection is down; the page reloads every 5 seconds'
                    }
                >
                    {live ? (
                        <>
                            <span className="relative flex h-2 w-2" aria-hidden="true">
                                <span className="bg-live animate-live-pulse absolute inset-0 rounded-full" />
                                <span className="bg-live relative h-2 w-2 rounded-full" />
                            </span>
                            Live
                        </>
                    ) : (
                        <>
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            Refreshing every 5 s
                        </>
                    )}
                </span>
            </div>

            {error && <Banner>{error}</Banner>}

            {device.pending_hardware && registered && (
                <HardwareWarning
                    device={device}
                    busy={busy}
                    onAccept={() => editing.askAccept(device)}
                />
            )}

            <AttentionList
                issues={issues}
                device={device}
                commands={unitConsole.commands}
                runningKey={runningKey}
                onRun={runSuggestion}
            />

            {registered && (
                <Tabs
                    label="Unit sections"
                    value={tab}
                    onChange={setTab}
                    tabs={[
                        { value: 'overview', label: 'Overview' },
                        { value: 'cards', label: 'Cards' },
                        { value: 'checks', label: 'Checks' },
                        { value: 'details', label: 'Details' },
                    ]}
                />
            )}

            {tab === 'overview' && (
                <OverviewTab
                    device={device}
                    vehicle={vehicle}
                    fleet={fleet}
                    samples={samples}
                    now={now}
                    onEditVehicle={editing.editVehicle}
                />
            )}
            {tab === 'cards' && (
                <UnitCards device={device} tripRunning={fleet?.state === 'on_trip'} />
            )}
            {tab === 'checks' && (
                <Card className="p-4 sm:p-5">
                    <h2 className="text-base font-semibold">Remote checks</h2>
                    <p className="text-on-surface-variant mt-0.5 mb-4 text-xs">
                        Ask the unit to check itself and watch what it says. Nothing is saved for
                        later: a check goes only to a unit that is online.
                    </p>
                    <UnitChecks device={device} console={unitConsole} suggested={suggested} />
                </Card>
            )}
            {tab === 'details' && (
                <DetailsTab
                    device={device}
                    busy={busy}
                    onRemove={() => editing.askRemove(device)}
                />
            )}

            {editing.dialogs}
        </Page>
    )
}
