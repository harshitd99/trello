import type { ReactNode } from 'react';

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number;
  icon?: ReactNode;
  hidden?: boolean;
}

export interface TabsProps<T extends string = string> {
  items: readonly TabItem<T>[];
  activeTab: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  variant?: 'underline' | 'pills';
  className?: string;
}

export function Tabs<T extends string = string>({
  items,
  activeTab,
  onChange,
  ariaLabel,
  variant = 'underline',
  className,
}: TabsProps<T>) {
  const visibleItems = items.filter((item) => !item.hidden);

  return (
    <nav className={`ui-tabs ui-tabs--${variant} ${className ?? ''}`} aria-label={ariaLabel}>
      {visibleItems.map((item) => {
        const isActive = item.id === activeTab;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={isActive}
            className={`ui-tabs__item ${isActive ? 'ui-tabs__item--active' : ''}`}
            onClick={() => onChange(item.id)}
          >
            {item.icon ? <span className="ui-tabs__icon">{item.icon}</span> : null}
            <span>{item.label}</span>
            {item.count !== undefined ? <span className="ui-tabs__count">{item.count}</span> : null}
          </button>
        );
      })}
    </nav>
  );
}
