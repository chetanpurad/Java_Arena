import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type ThemeChoice = 'light' | 'dark' | 'system';

const ThemeContext = createContext<{ theme: ThemeChoice; resolved: 'light' | 'dark'; setTheme: (t: ThemeChoice) => void } | null>(null);

/** JavaArena has one look (black and gold), so the theme is always dark. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => { document.documentElement.classList.add('dark'); }, []);
  const [value] = useState({ theme: 'dark' as ThemeChoice, resolved: 'dark' as const, setTheme: (_t: ThemeChoice) => undefined });
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
