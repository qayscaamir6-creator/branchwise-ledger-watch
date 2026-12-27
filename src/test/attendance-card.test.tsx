import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttendanceCard } from "@/components/AttendanceCard";
import type { AttendanceRow } from "@/lib/attendance";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), staff: [] as unknown[], branch: [] as unknown[], mine: {} as Record<string, unknown[]> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// 08:00 East Africa Time: the morning shift (06:00–13:30) is running.
vi.mock("@/hooks/useNow", () => ({ useNow: () => new Date("2026-12-27T08:00:00+03:00").getTime() }));
vi.mock("@/hooks/useBranchAttendance", () => ({
  useShiftStaff: () => ({ data: mocks.staff, isLoading: false }),
  useBranchAttendance: () => ({ data: mocks.branch }),
  useMyAttendance: (id: string | null) => ({ data: id ? (mocks.mine[id] ?? []) : [] }),
  useAttendanceSettings: () => ({ data: { grace_minutes: 30, late_penalty: 1, day_start: "06:00", afternoon_start: "13:30", night_start: "23:00" } }),
}));

const accounts = [{ id: "suldaan", name: "Suldaan" }, { id: "buundo", name: "Buundo" }];
const cali = { id: "cali", branch_id: "suldaan", full_name: "CALI", shift: "day", accounts };
const yaxye = { id: "yaxye", branch_id: "suldaan", full_name: "YAXYE", shift: "afternoon", accounts: [accounts[0]] };
const record = (id: string, staff_id: string, clock_out_at: string | null): AttendanceRow => ({
  id, branch_id: "suldaan", staff_id, shift: "day", work_date: "2026-12-26", clock_in_at: "2026-12-26T03:05:00Z", clock_out_at, shift_start_time: "06:00",
  is_late: false, late_minutes: 0, excused: false, shift_key: "day", covered_account_ids: ["suldaan"], penalty_amount: 1, scheduled_start_at: null, scheduled_end_at: null,
});
const show = () => render(<QueryClientProvider client={new QueryClient()}><AttendanceCard branchId="suldaan" userId="user" currencyCode="USD" readOnly={false} /></QueryClientProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.staff = [cali, yaxye];
  mocks.branch = [];
  mocks.mine = { cali: [record("c1", "cali", "2026-12-26T10:30:00Z")], yaxye: [record("y1", "yaxye", "2026-12-26T19:00:00Z")] };
  mocks.rpc.mockResolvedValue({ data: { is_late: false, clock_in_at: "2026-12-27T05:00:00Z" }, error: null });
});

describe("one-tap clock-in", () => {
  it("fills in the name, the current shift and the assigned accounts, and clocks in with one tap", async () => {
    show();
    expect(screen.getByTestId("attendance-name")).toHaveTextContent("CALI");
    expect(screen.getByTestId("attendance-shift")).toHaveTextContent("Galinka Subaxda");
    expect(screen.getByLabelText("Suldaan")).toBeChecked();
    expect(screen.getByLabelText("Buundo")).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Bilow Shaqada" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("clock_in_accounts", { _staff_id: "cali", _shift: "day", _accounts: ["suldaan", "buundo"] }));
  });

  it("shows only the chosen employee's own history", () => {
    show();
    const history = within(screen.getByTestId("attendance-history"));
    expect(history.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByText("YAXYE")).not.toBeInTheDocument();
  });

  it("asks for a name instead of guessing when two people share the shift", () => {
    mocks.staff = [cali, { ...yaxye, shift: "day" }];
    show();
    expect(screen.getByRole("group", { name: "Dooro magacaaga" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Bilow Shaqada" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("attendance-history")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /YAXYE/ }));
    expect(screen.getByTestId("attendance-name")).toHaveTextContent("YAXYE");
    expect(screen.getByRole("button", { name: "Bilow Shaqada" })).toBeEnabled();
  });

  it("shows the running shift with clock-out instead of the start button", () => {
    mocks.mine = { cali: [record("open", "cali", null)] };
    mocks.branch = [{ ...record("open", "cali", null), work_date: "2026-12-27" }];
    mocks.staff = [cali];
    show();
    expect(screen.getByRole("button", { name: "Dhamee Shaqada (Clock-Out)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Bilow Shaqada" })).not.toBeInTheDocument();
  });
});
