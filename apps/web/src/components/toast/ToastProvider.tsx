import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ToastContext,
  type ShowToastInput,
  type ToastContextValue,
  type ToastItem,
} from './ToastContext';

export interface ToastProviderProps {
  children: ReactNode;
  defaultDurationMs?: number;
}

const MAX_VISIBLE_TOASTS = 4;

export function ToastProvider({ children, defaultDurationMs = 4500 }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counterRef = useRef(0);
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (input: ShowToastInput): string => {
      counterRef.current += 1;
      const id = `toast-${counterRef.current}`;
      const nextToast: ToastItem = {
        id,
        variant: input.variant ?? 'info',
        title: input.title,
        message: input.message,
      };

      setToasts((prev) => [...prev.slice(-(MAX_VISIBLE_TOASTS - 1)), nextToast]);

      const duration = input.durationMs ?? defaultDurationMs;
      if (duration > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [defaultDurationMs, dismissToast],
  );

  useEffect(() => {
    const activeTimers = timersRef.current;
    return () => {
      for (const timer of activeTimers.values()) {
        clearTimeout(timer);
      }
      activeTimers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ toasts, showToast, dismissToast }),
    [toasts, showToast, dismissToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toasts.length > 0 ? (
        <div className="toast-viewport" aria-live="polite" aria-label="Notifications toast region">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`toast toast--${toast.variant}`}
              role={toast.variant === 'error' ? 'alert' : 'status'}
            >
              <span className="toast__icon" aria-hidden="true">
                {toast.variant === 'error' ? (
                  <XCircle size={18} />
                ) : toast.variant === 'success' ? (
                  <CheckCircle2 size={18} />
                ) : (
                  <Info size={18} />
                )}
              </span>
              <div className="toast__body">
                <strong className="toast__title">{toast.title}</strong>
                {toast.message ? <p className="toast__message">{toast.message}</p> : null}
              </div>
              <button
                type="button"
                className="toast__dismiss"
                aria-label={`Dismiss ${toast.title}`}
                onClick={() => dismissToast(toast.id)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}
