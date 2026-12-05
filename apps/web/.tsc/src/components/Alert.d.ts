import type { ReactNode } from 'react';
export type AlertVariant = 'error' | 'success' | 'info' | 'warning';
export interface AlertProps {
    variant?: AlertVariant;
    children: ReactNode;
}
export declare function Alert({ variant, children }: AlertProps): import("react").JSX.Element;
//# sourceMappingURL=Alert.d.ts.map