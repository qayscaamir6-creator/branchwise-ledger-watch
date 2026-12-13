import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider, THEME_STORAGE_KEY } from "@/components/ThemeProvider";
import { ThemeToggle } from "@/components/ThemeToggle";

afterEach(() => { cleanup(); localStorage.clear(); document.documentElement.classList.remove("dark"); vi.restoreAllMocks(); });
describe("Saved dashboard theme", () => {
  it("saves dark mode and restores it when reopened", async () => {
    const view = render(<ThemeProvider><ThemeToggle /></ThemeProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Daar Muuqaalka Madow" }));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");
    view.unmount();
    document.documentElement.classList.remove("dark");
    render(<ThemeProvider><ThemeToggle /></ThemeProvider>);
    await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
    fireEvent.click(screen.getByRole("button", { name: "Daar Muuqaalka Iftiinka" }));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(document.documentElement).not.toHaveClass("dark");
  });
  it("still switches when browser storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    render(<ThemeProvider><ThemeToggle /></ThemeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Daar Muuqaalka Madow" }));
    expect(document.documentElement).toHaveClass("dark");
  });
});