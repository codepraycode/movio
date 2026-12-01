import { useContext } from 'react'
import { SnackbarContext, type ShowSnackbar } from '../components/ui/snackbar-context'

export function useSnackbar(): ShowSnackbar {
    const show = useContext(SnackbarContext)
    if (!show) throw new Error('useSnackbar must be used inside SnackbarProvider')
    return show
}
