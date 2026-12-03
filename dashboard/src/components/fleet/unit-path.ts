import type { TapTraceDevice } from '../../lib/api'

// Where a unit's own screen lives.
export const unitPath = (device: TapTraceDevice) => `/fleet/units/${device.device_id}`
