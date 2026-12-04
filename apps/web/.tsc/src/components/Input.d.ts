import type { InputHTMLAttributes, ReactNode } from 'react';
export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
    id: string;
    label: string;
    error?: string;
    hint?: string;
    rightAddon?: ReactNode;
}
export declare function Input({ id, label, error, hint, rightAddon, className, ...rest }: InputProps): import("react").JSX.Element;
//# sourceMappingURL=Input.d.ts.map