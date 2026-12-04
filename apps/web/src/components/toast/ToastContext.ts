import { createContext } from 'react';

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

export const ToastContext = createContext<ToastContextValue | null>(null);
