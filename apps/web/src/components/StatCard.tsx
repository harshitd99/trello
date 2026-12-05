import type { ReactNode } from 'react';

export type StatCardTone = 'indigo' | 'blue' | 'emerald' | 'amber';

export interface StatCardProps {
  label: string;
  value: string | number;
  icon: ReactNode;
  tone?: StatCardTone;
  hint?: string;
}

export function StatCard({ label, value, icon, tone = 'indigo', hint }: StatCardProps) {
  return (
    <div className="surface-card stat-card">
      <div className={`stat-card__icon stat-card__icon--${tone}`} aria-hidden="true">
        {icon}
      </div>
      <div className="stat-card__body">
        <p className="stat-card__value">{value}</p>
        <p className="stat-card__label">{label}</p>
        {hint ? <p className="stat-card__hint">{hint}</p> : null}
      </div>
    </div>
  );
}
