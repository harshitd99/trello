import type { ReactNode } from 'react';

export type AlertVariant = 'error' | 'success' | 'info';

export interface AlertProps {
  variant?: AlertVariant;
  children: ReactNode;
}

export function Alert({ variant = 'info', children }: AlertProps) {
  const role = variant === 'error' ? 'alert' : 'status';

  return (
    <div className={`alert alert--${variant}`} role={role}>
      {children}
    </div>
  );
}
