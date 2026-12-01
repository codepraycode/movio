import type { HardwareIds } from '../../lib/api'

export const HARDWARE_LABELS: Record<keyof HardwareIds, string> = {
    hardware_mac: 'ESP32 MAC',
    modem_imei: 'Modem IMEI',
    sim_iccid: 'SIM ICCID',
}
export const HARDWARE_FIELDS = Object.keys(HARDWARE_LABELS) as (keyof HardwareIds)[]
