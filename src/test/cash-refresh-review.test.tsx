import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CashRefreshReview } from "@/components/CashRefreshReview";
const mocks = vi.hoisted(() => ({ preview: vi.fn(), confirm: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/cash.functions", () => ({ previewCashRefresh: mocks.preview, confirmCashRefresh: mocks.confirm }));
vi.mock("@/lib/image-upload", () => ({ imageToDataUrl: async () => "data:image/jpeg;base64,AA==" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
function open() { render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CashRefreshReview userId="user" currencyCode="USD" disabled={false} /></QueryClientProvider>); fireEvent.change(screen.getByTestId("cash-refresh-file"), { target: { files: [new File(["img"], "image.jpg", { type: "image/jpeg" })] } }); }
beforeEach(() => { vi.clearAllMocks(); mocks.preview.mockResolvedValue({ reviewId: "review", rows: [{ branchId: "s", branchName: "Suldaan", mobcashId: "1178638", oldBalance: 400, balance: 477.27 }, { branchId: "b", branchName: "Buundo", mobcashId: "1382583", oldBalance: 100, balance: 90.64 }], unmatched: [] }); mocks.confirm.mockResolvedValue({ count: 2 }); });
describe("cash refresh confirmation", () => {
 it("reviews both matched balances and changes without saving on upload, then confirms only the server review ID", async () => {
   open(); await screen.findByText("Suldaan • #1178638");
   expect(screen.getByText("Buundo • #1382583")).toBeInTheDocument();
   expect(screen.getByText("▲ $77.27")).toBeInTheDocument(); expect(screen.getByText("▼ $9.36")).toBeInTheDocument();
   expect(mocks.confirm).not.toHaveBeenCalled();
   fireEvent.click(screen.getByRole("button", { name: "Xaqiiji oo Kaydi Hadhaaga ✅" }));
   await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith({ data: { reviewId: "review" } }));
 });
 it("cancels without changing any balances", async () => {
   open(); await screen.findByText("Suldaan • #1178638"); fireEvent.click(screen.getByRole("button", { name: "Jooji" }));
   expect(mocks.confirm).not.toHaveBeenCalled();
 });
});
