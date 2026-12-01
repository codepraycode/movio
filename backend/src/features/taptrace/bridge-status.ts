// What the MQTT bridge is doing, for the dashboard's Settings page. In its own file
// because the bridge already depends on the settings (a direct import would loop).
export interface BridgeStatus {
    state: 'connected' | 'disconnected' | 'off';
    last_message_at: string | null; // since this server started
}

const status: BridgeStatus = { state: 'off', last_message_at: null };

export const bridgeStatus = (): BridgeStatus => ({ ...status });

export function setBridgeState(state: BridgeStatus['state']): void {
    status.state = state;
}

export function noteBridgeMessage(): void {
    status.last_message_at = new Date().toISOString();
}
