import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface DropdownMenuProps {
  trigger: (props: { isOpen: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  label: string;
  className?: string;
}

export function DropdownMenu({
  trigger,
  children,
  align = 'right',
  label,
  className,
}: DropdownMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [isOpen]);

  return (
    <div className={`dropdown ${className ?? ''}`} ref={containerRef}>
      {trigger({ isOpen, toggle: () => setIsOpen((prev) => !prev) })}
      {isOpen ? (
        <div className={`dropdown__menu dropdown__menu--${align}`} role="menu" aria-label={label}>
          {children(() => setIsOpen(false))}
        </div>
      ) : null}
    </div>
  );
}
