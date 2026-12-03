import { useCallback, useState, type ReactNode } from 'react'
import { AuthContext, type AuthContextValue } from './auth-context'
import {
    clearStoredUser,
    clearToken,
    decodeToken,
    getStoredUser,
    isTokenValid,
    setStoredUser,
    setToken as persistToken,
    getToken,
    type StoredUser,
} from '../lib/auth'
import { resetSocket } from '../lib/socket'

function readAuthState(): Pick<AuthContextValue, 'isAuthenticated' | 'isAdmin' | 'user'> {
    const token = getToken()
    if (!isTokenValid(token)) {
        return { isAuthenticated: false, isAdmin: false, user: null }
    }
    return {
        isAuthenticated: true,
        isAdmin: decodeToken(token as string)?.is_admin === true,
        user: getStoredUser(),
    }
}

export function AuthProvider({ children }: { children: ReactNode }) {
    // Initialized synchronously from localStorage so the first render already
    // knows whether the session is valid - no flash of protected content.
    const [state, setState] = useState(readAuthState)

    const login = useCallback((token: string, user: StoredUser) => {
        persistToken(token)
        setStoredUser(user)
        resetSocket()
        setState(readAuthState())
    }, [])

    const logout = useCallback(() => {
        clearToken()
        clearStoredUser()
        resetSocket()
        setState({ isAuthenticated: false, isAdmin: false, user: null })
    }, [])

    return (
        <AuthContext.Provider value={{ ...state, login, logout }}>{children}</AuthContext.Provider>
    )
}
