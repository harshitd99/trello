import { type ReactNode } from 'react';
export interface AuthProviderProps {
    children: ReactNode;
    /**
     * Disables automatic session restoration on mount when needed in isolated unit tests.
     */
    skipInitialRestore?: boolean;
}
export declare function AuthProvider({ children, skipInitialRestore }: AuthProviderProps): import("react").JSX.Element;
//# sourceMappingURL=AuthProvider.d.ts.map