import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "./ThemeProvider";

export function ThemeToggle({ onBanner = false }: { onBanner?: boolean }) {
  const { theme, toggleTheme, ready } = useTheme();
  const label = theme === "dark" ? "Daar Muuqaalka Iftiinka" : "Daar Muuqaalka Madow";
  return (
    <Button type="button" variant="outline" size="icon" disabled={!ready} onClick={toggleTheme}
      aria-label={label} title={label} aria-pressed={theme === "dark"}
      className={`h-10 w-10 shrink-0 rounded-xl ${onBanner ? "admin-sign-out" : "text-primary"}`}>
      {theme === "dark" ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
    </Button>
  );
}