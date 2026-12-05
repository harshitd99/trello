import type { InputHTMLAttributes } from 'react';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  id: string;
  label: string;
  description?: string;
}

export function Checkbox({ id, label, description, className, ...rest }: CheckboxProps) {
  return (
    <label className={`checkbox-field ${className ?? ''}`} htmlFor={id}>
      <input id={id} type="checkbox" className="checkbox-field__input" {...rest} />
      <span className="checkbox-field__content">
        <span className="checkbox-field__label">{label}</span>
        {description ? <span className="checkbox-field__description">{description}</span> : null}
      </span>
    </label>
  );
}
