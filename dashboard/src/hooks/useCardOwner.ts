import { useCallback } from 'react'
import { getCards, type Card } from '../lib/api'
import { useResource } from './useResource'

// Who a tapped card belongs to. One tap is enough: the reading session already says the
// card is linked (`linked_to`); this asks the card list for the rest (name, when, by whom).
// It asks again whenever `linked_to` changes, so a link or an unlink shows at once.
export function useCardOwner(uid: string, linkedTo: string | null) {
    const load = useCallback(async (): Promise<Card | null> => {
        if (!linkedTo) return null
        // The search also matches parts of UIDs and names, so keep only this exact card.
        const cards = await getCards(uid)
        return cards.find((c) => c.nfc_uid === uid) ?? null
    }, [uid, linkedTo])
    return useResource(load, 'Could not load who owns this card.')
}
