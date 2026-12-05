import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode } from 'react';

export type AlertVariant = 'error' | 'success' | 'info' | 'warning';

export interface AlertProps {
  variant?: AlertVariant;
  children: ReactNode;
}

export function Alert({ variant = 'info', children }: AlertProps) {
  const role = variant === 'error' ? 'alert' : 'status';

  const icon =
    variant === 'error' || variant === 'warning' ? (
      <AlertTriangle size={16} className="alert__icon" aria-hidden="true" />
    ) : variant === 'success' ? (
      <CheckCircle2 size={16} className="alert__icon" aria-hidden="true" />
    ) : (
      <Info size={16} className="alert__icon" aria-hidden="true" />
    );

  return (
    <div className={`alert alert--${variant}`} role={role}>
      {icon}
      <div className="alert__content">{children}</div>
    </div>
  );
}
