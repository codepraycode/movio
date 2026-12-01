import { createContext } from 'react'

export type ShowSnackbar = (message: string, tone?: 'default' | 'error') => void

export const SnackbarContext = createContext<ShowSnackbar | null>(null)
