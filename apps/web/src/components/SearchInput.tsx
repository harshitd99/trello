import { Search, X } from 'lucide-react';
import type { InputHTMLAttributes } from 'react';

export interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  id: string;
  label: string;
  hideLabel?: boolean;
  value: string;
  onClear?: () => void;
}

export function SearchInput({
  id,
  label,
  hideLabel = false,
  value,
  onClear,
  className,
  ...rest
}: SearchInputProps) {
  return (
    <div className={`search-input ${className ?? ''}`}>
      <label className={hideLabel ? 'sr-only' : 'field__label'} htmlFor={id}>
        {label}
      </label>
      <div className="search-input__control">
        <Search size={16} className="search-input__icon" aria-hidden="true" />
        <input id={id} type="search" value={value} className="search-input__field" {...rest} />
        {value && onClear ? (
          <button
            type="button"
            className="search-input__clear"
            aria-label={`Clear ${label}`}
            onClick={onClear}
          >
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
