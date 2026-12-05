import type { ReactNode } from 'react';
export interface AuthLayoutProps {
    title: string;
    subtitle: string;
    mode?: 'login' | 'signup';
    children: ReactNode;
    footer?: ReactNode;
}
export declare function AuthLayout({ title, subtitle, mode, children, footer }: AuthLayoutProps): import("react").JSX.Element;
//# sourceMappingURL=AuthLayout.d.ts.map