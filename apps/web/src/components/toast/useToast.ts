import { useContext } from 'react';
import { ToastContext, type ShowToastInput, type ToastContextValue } from './ToastContext';

const NOOP_TOAST_CONTEXT: ToastContextValue = {
  toasts: [],
  showToast: (_input: ShowToastInput) => '',
  dismissToast: () => undefined,
};

export function useToast(): ToastContextValue {
  return useContext(ToastContext) ?? NOOP_TOAST_CONTEXT;
}
