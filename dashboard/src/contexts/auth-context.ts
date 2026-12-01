import { createContext } from 'react'
import type { StoredUser } from '../lib/auth'

export interface AuthContextValue {
    isAuthenticated: boolean
    isAdmin: boolean
    user: StoredUser | null
    login: (token: string, user: StoredUser) => void
    logout: () => void
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)
