import { useContext } from 'react'
import { FleetContext, type Fleet } from '../contexts/fleet-context'

export function useFleet(): Fleet {
    const fleet = useContext(FleetContext)
    if (!fleet) throw new Error('useFleet must be used inside FleetProvider')
    return fleet
}
