// @paystack/inline-js ships plain JavaScript with no types, so we describe only
// the part TopUp.tsx uses. Source: the package README, "resumeTransaction".
// Using another Paystack method? Add it here first.
declare module '@paystack/inline-js' {
    interface PaystackCallbacks {
        onSuccess?: (transaction: { id: number; reference: string; message: string }) => void
        onCancel?: () => void
        onError?: (error: { message: string }) => void
    }

    export default class PaystackPop {
        resumeTransaction(accessCode: string, callbacks?: PaystackCallbacks): unknown
    }
}
