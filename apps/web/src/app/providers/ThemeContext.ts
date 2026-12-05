import { createContext, useContext } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export interface ThemeContextValue {
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  compactDensity: boolean;
  setCompactDensity: (compact: boolean) => void;
}

const defaultThemeValue: ThemeContextValue = {
  themeMode: 'light',
  resolvedTheme: 'light',
  setThemeMode: () => {},
  toggleTheme: () => {},
  sidebarCollapsed: false,
  setSidebarCollapsed: () => {},
  compactDensity: false,
  setCompactDensity: () => {},
};

export const ThemeContext = createContext<ThemeContextValue>(defaultThemeValue);

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
