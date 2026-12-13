import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ForceUpdateScreen } from "@/components/ForceUpdateScreen";

const mocks = vi.hoisted(() => ({ notify: null as (() => void) | null, update: vi.fn(), stop: vi.fn() }));
vi.mock("@/lib/pwa", () => ({
  registerPwa: async () => ({}),
  watchAppUpdates: (_registration: unknown, notify: () => void) => { mocks.notify = notify; return mocks.stop; },
  forceUpdateApplication: mocks.update,
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it("blocks dismissal and keeps the update screen open when updating fails", async () => {
  mocks.update.mockRejectedValue(new Error("Internet-ka ku xidh si aad app-ka u cusboonaysiiso."));
  render(<ForceUpdateScreen />);
  await act(async () => {});
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  act(() => mocks.notify?.());
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cusboonaysii Hadda (Update Now)" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Internet-ka ku xidh");
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cusboonaysii Hadda (Update Now)" })).toBeEnabled();
});