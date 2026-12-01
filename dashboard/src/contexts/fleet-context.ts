import { createContext } from 'react'
import type { ActiveTrip } from '../lib/api'

export interface Fleet {
    trips: ActiveTrip[] | null // null until the first load
    error: string | null
    connected: boolean // the live (Socket.io) feed
    openComplaints: number | null // about the service
    deletionRequests: number | null // account deletions not yet dealt with
    refreshTrips: () => Promise<void>
    refreshComplaints: () => Promise<void>
}

export const FleetContext = createContext<Fleet | null>(null)
