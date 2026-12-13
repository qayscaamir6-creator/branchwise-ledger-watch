import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Theme = "light" | "dark";
export const THEME_STORAGE_KEY = "suldaan-theme";
const ThemeContext = createContext<{ theme: Theme; toggleTheme: () => void; ready: boolean }>({ theme: "light", toggleTheme: () => {}, ready: false });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let saved: Theme = "light";
    try { saved = localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light"; } catch { /* Storage can be unavailable in private browsers. */ }
    setTheme(saved);
    document.documentElement.classList.toggle("dark", saved === "dark");
    setReady(true);
    const sync = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const next = event.newValue === "dark" ? "dark" : "light";
      setTheme(next);
      document.documentElement.classList.toggle("dark", next === "dark");
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* Still switch for this visit. */ }
  };
  return <ThemeContext.Provider value={{ theme, toggleTheme, ready }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);