export type ToastVariant = 'success' | 'info' | 'error';
export interface ToastItem {
    id: string;
    variant: ToastVariant;
    title: string;
    message?: string;
}
export interface ShowToastInput {
    variant?: ToastVariant;
    title: string;
    message?: string;
    durationMs?: number;
}
export interface ToastContextValue {
    toasts: readonly ToastItem[];
    showToast: (input: ShowToastInput) => string;
    dismissToast: (id: string) => void;
}
export declare const ToastContext: import("react").Context<ToastContextValue | null>;
//# sourceMappingURL=ToastContext.d.ts.map