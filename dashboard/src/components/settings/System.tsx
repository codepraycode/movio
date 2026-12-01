import type { ReactNode } from 'react'
import { CheckCircle2, CircleDashed, TriangleAlert, type LucideIcon } from 'lucide-react'
import { API_ORIGIN, type Settings } from '../../lib/api'
import { Section } from '../ui/Section'
import { StatusChip, type Tone } from '../ui/StatusChip'
import { formatDateTime } from '../../lib/format'

const ICON: Partial<Record<Tone, LucideIcon>> = {
    positive: CheckCircle2,
    warning: TriangleAlert,
    neutral: CircleDashed,
}

// How the server is set up. Changing any of this happens on the server, not here.
export function System({ system }: { system: Settings['system'] }) {
    const bridge = system.taptrace_bridge
    return (
        <Section
            title="Server connections"
            description="Read only. These are set in the server's environment (docs/DEPLOYMENT.md)."
            flush
        >
            <dl className="divide-outline-variant border-outline-variant divide-y border-t">
                <Row
                    label="TapTrace bridge"
                    tone={
                        bridge.state === 'connected'
                            ? 'positive'
                            : bridge.state === 'off'
                              ? 'neutral'
                              : 'warning'
                    }
                    status={
                        bridge.state === 'connected'
                            ? 'Connected'
                            : bridge.state === 'off'
                              ? 'Off'
                              : 'Disconnected'
                    }
                >
                    {bridge.state === 'off'
                        ? 'No broker is configured, so units can’t reach MovIO.'
                        : bridge.last_message_at
                          ? `Last message from a unit: ${formatDateTime(bridge.last_message_at)}`
                          : 'No message from a unit since the server started.'}
                </Row>
                <Row
                    label="Online payments"
                    tone={system.paystack === 'live' ? 'positive' : 'warning'}
                    status={
                        system.paystack === 'live'
                            ? 'Live'
                            : system.paystack === 'test'
                              ? 'Test mode'
                              : 'Not set up'
                    }
                >
                    {system.paystack === 'live'
                        ? 'Paystack takes real money.'
                        : system.paystack === 'test'
                          ? 'Paystack test keys: no real money moves.'
                          : 'No Paystack key on the server.'}
                </Row>
                <Row
                    label="Super admin"
                    tone={system.super_admin_configured ? 'positive' : 'warning'}
                    status={system.super_admin_configured ? 'Set' : 'Not set'}
                >
                    Named by the server’s configuration.
                </Row>
                <Row
                    label="Allowed websites"
                    tone={system.cors_restricted ? 'positive' : 'warning'}
                    status={system.cors_restricted ? 'Restricted' : 'Open to all'}
                >
                    Which web addresses may call the server from a browser.
                </Row>
                <Row label="Server address" tone="neutral">
                    <span className="font-mono break-all">{API_ORIGIN}</span>
                </Row>
            </dl>
        </Section>
    )
}

function Row({
    label,
    tone,
    status,
    children,
}: {
    label: string
    tone: Tone
    status?: string
    children: ReactNode
}) {
    return (
        <div className="grid items-center gap-x-4 gap-y-1 px-5 py-3.5 sm:grid-cols-[12rem_9rem_1fr]">
            <dt className="font-medium">{label}</dt>
            <dd>
                {status && (
                    <StatusChip tone={tone} icon={ICON[tone]}>
                        {status}
                    </StatusChip>
                )}
            </dd>
            <dd className="text-on-surface-variant">{children}</dd>
        </div>
    )
}
