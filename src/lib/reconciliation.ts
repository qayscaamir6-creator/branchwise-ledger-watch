/** Browser-safe rules for the daily reconciliation sheet (Shaxda Xisaabta Maalinlaha ah). */

export type SheetRow = { branchId: string; name: string; target: number; closing: number | null; submitted?: number | null; deducted?: number };
export type DifferenceStatus = "above" | "equal" | "below";
export const TOTAL_ROW_NAME = "WADARTA GUUD";

const round2 = (value: number) => Math.round(value * 100) / 100;

/** The accounting day follows the business's Africa/Mogadishu calendar. */
export function currentBusinessDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Mogadishu", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Moves a YYYY-MM-DD accounting date by whole days (negative = earlier). */
export function shiftBusinessDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const moved = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  return moved.toISOString().slice(0, 10);
}

/** Zero and an empty cell both mean that the branch has not submitted today. */
export function hasSubmittedAmount(row: Pick<SheetRow, "submitted" | "closing">): boolean {
  const amount = row.submitted === undefined ? row.closing : row.submitted;
  return amount !== null && Number.isFinite(amount) && amount > 0;
}

/** Separate staff submissions from Admin withdrawals; remaining balance may be below zero. */
export function reconciliationAmounts(submitted: number, deducted: number, target: number) {
  const closing = round2(round2(submitted) - round2(deducted));
  return { closing, difference: closingDifference(closing, target) };
}

export function canWriteDeduction(isMainAdmin: boolean): boolean {
  return isMainAdmin;
}

/** Closing balance minus the target capital. */
export function closingDifference(closing: number, target: number): number {
  return round2(closing - target);
}

export function differenceStatus(difference: number): DifferenceStatus {
  return difference > 0 ? "above" : difference < 0 ? "below" : "equal";
}

/** "$1,000" for whole dollars, "$0.50" when there are cents. */
export function formatSheetMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? round2(amount) : 0;
  const whole = Number.isInteger(safe);
  const text = Math.abs(safe).toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  return `${safe < 0 ? "-" : ""}$${text}`;
}

/** "+$6", "$0" or "-$1 (Wuu dhiman yahay)". */
export function formatDifference(difference: number): string {
  const status = differenceStatus(round2(difference));
  if (status === "above") return `+${formatSheetMoney(difference)}`;
  if (status === "below") return `${formatSheetMoney(difference)} (Wuu dhiman yahay)`;
  return "$0";
}

export function sheetTotals(rows: ReadonlyArray<SheetRow>) {
  const targetTotal = round2(rows.reduce((sum, row) => sum + row.target, 0));
  const closingTotal = round2(rows.reduce((sum, row) => sum + (row.closing ?? 0), 0));
  const submittedTotal = round2(rows.reduce((sum, row) => sum + (row.submitted ?? row.closing ?? 0), 0));
  const deductedTotal = round2(rows.reduce((sum, row) => sum + (row.deducted ?? 0), 0));
  const complete = rows.length > 0 && rows.every((row) => row.closing !== null);
  const net = round2(closingTotal - targetTotal);
  return { targetTotal, submittedTotal, deductedTotal, closingTotal, net, complete };
}

/** Every missing amount: each row below its target, plus the grand total when at least one row is filled and it is short. */
export function sheetDeficits(rows: ReadonlyArray<SheetRow>): { name: string; missing: number }[] {
  const list: { name: string; missing: number }[] = [];
  for (const row of rows) {
    if (row.closing === null || !hasSubmittedAmount(row)) continue;
    const difference = closingDifference(row.closing, row.target);
    if (difference < 0) list.push({ name: row.name, missing: -difference });
  }
  // The grand-total alarm compares only branches that actually submitted; unsubmitted zeros stay silent.
  const submittedRows = rows.filter((row) => row.closing !== null && hasSubmittedAmount(row));
  const submittedTarget = round2(submittedRows.reduce((sum, row) => sum + row.target, 0));
  const submittedClosing = round2(submittedRows.reduce((sum, row) => sum + (row.closing ?? 0), 0));
  if (submittedRows.length > 0 && submittedClosing < submittedTarget) {
    list.push({ name: TOTAL_ROW_NAME, missing: round2(submittedTarget - submittedClosing) });
  }
  return list;
}

/** Total profit counts only the rows above their target; commission comes off it. */
export function profitSummary(rows: ReadonlyArray<SheetRow>, commission: number) {
  const totalProfit = round2(
    rows.reduce((sum, row) => sum + (row.closing === null ? 0 : Math.max(0, row.closing - row.target)), 0),
  );
  const safeCommission = Number.isFinite(commission) && commission > 0 ? round2(commission) : 0;
  return { totalProfit, commission: safeCommission, netProfit: round2(totalProfit - safeCommission) };
}

export type ClosingRow = { branch_id: string; closing_date: string; closing_balance: number; submitted_amount?: number | null };

/** The newest closing per branch; it is that branch's current balance. */
export function latestClosings<T extends ClosingRow>(closings: ReadonlyArray<T>): Map<string, T> {
  const map = new Map<string, T>();
  for (const row of closings) {
    if ((row.submitted_amount ?? row.closing_balance) === 0) continue;
    const current = map.get(row.branch_id);
    if (!current || row.closing_date > current.closing_date) map.set(row.branch_id, row);
  }
  return map;
}

/** A branch's balance is its newest closing; the old ledger total applies only until the first closing. */
export function effectiveBalance(latest: ClosingRow | undefined, ledgerNet: number): number {
  return latest ? Number(latest.closing_balance) : ledgerNet;
}

/** Plain-text daily report for pasting into WhatsApp. */
/** companyTotals false gives a branch report: its own row only, with no company totals or profit. */
export function buildDailyReport(input: { date: string; rows: ReadonlyArray<SheetRow>; commission: number; notes: string; companyTotals?: boolean }): string {
  const company = input.companyTotals !== false;
  const [y, m, d] = input.date.split("-");
  const totals = sheetTotals(input.rows);
  const profit = profitSummary(input.rows, input.commission);
  const deficits = sheetDeficits(input.rows).filter((item) => company || item.name !== TOTAL_ROW_NAME);
  const lines = [
    "*SULDAAN SMART — Warbixinta Xisaabta Maalinlaha ah*",
    `Taariikhda: ${d ?? ""}/${m ?? ""}/${y ?? ""}`,
    "",
    ...input.rows.map((row) =>
      row.closing === null || !hasSubmittedAmount(row)
        ? `${row.name}: — (Laga rabo ${formatSheetMoney(row.target)})`
        : row.submitted !== undefined
          ? `${row.name}: SOO GUDBIYAY ${formatSheetMoney(row.submitted ?? 0)} | LAGA JARAY -${formatSheetMoney(row.deducted ?? 0)} | XIDHITAANKA ${formatSheetMoney(row.closing)} | TARGET ${formatSheetMoney(row.target)} → ${formatDifference(closingDifference(row.closing, row.target))}`
          : `${row.name}: ${formatSheetMoney(row.closing)} (Laga rabo ${formatSheetMoney(row.target)}) → ${formatDifference(closingDifference(row.closing, row.target))}`,
    ),
    ...(company ? [
      "",
      `*${TOTAL_ROW_NAME}*: ${formatSheetMoney(totals.closingTotal)} (Laga rabo ${formatSheetMoney(totals.targetTotal)}) → ${formatDifference(totals.net)}`,
      "",
      `TOTAL PROFIT (Faa'iidada Guud): ${formatSheetMoney(profit.totalProfit)}`,
      `Masaariifta / Commission-ka Shaqaalaha: ${formatSheetMoney(profit.commission)}`,
      `Faa'iidada Nadiifta ah (Net Profit): ${formatSheetMoney(profit.netProfit)}`,
    ] : []),
  ];
  if (deficits.length > 0) {
    lines.push("", "🚨 DIGNIIN: Lacag ayaa ka dhiman xisaabta!", ...deficits.map((item) => `- ${item.name}: ${formatSheetMoney(item.missing)}`));
  }
  if (input.notes.trim()) lines.push("", `Faahfaahin: ${input.notes.trim()}`);
  return lines.join("\n");
}

/** General Admin edits all rows; staff may only make their first own-branch submission. */
export function canWriteClosing(isMainAdmin: boolean, ownBranchId: string | null, rowBranchId: string, alreadySubmitted: boolean): boolean {
  return isMainAdmin || (!alreadySubmitted && ownBranchId !== null && ownBranchId === rowBranchId);
}

/** Splits a day's total (capital + profit) at the base capital: anything above the target is profit. */
export function capitalSplit(incomeTotal: number, target: number) {
  const income = Number.isFinite(incomeTotal) ? round2(incomeTotal) : 0;
  const base = Number.isFinite(target) && target > 0 ? target : 0;
  const profit = round2(Math.max(0, income - base));
  return { incomeTotal: income, profit, remaining: round2(income - profit) };
}

export type LedgerClosing = ClosingRow & { id: string; target_amount: number; notes: string; shift: string | null };
export type LedgerEntry = { id: string; branch_id: string; entry_date: string; income: number | string; expense: number | string };

export type DayBranch<C extends LedgerClosing, E extends LedgerEntry> = {
  branchId: string;
  closing: C | null;
  entries: E[];
  incomeTotal: number;
  profit: number;
  remaining: number;
};
export type LedgerDay<C extends LedgerClosing, E extends LedgerEntry> = {
  date: string;
  branches: DayBranch<C, E>[];
  summary: { incomeTotal: number; profit: number; remaining: number };
};

/**
 * Groups everything a day's staff sent, newest day first, with the daily footer figures.
 * A branch's total for a day is its closing balance, or the sum of its older ledger entries when the day has no closing;
 * profit is taken per branch against the target that applied (the closing's snapshot, else the current target).
 */
export function groupLedgerByDay<C extends LedgerClosing, E extends LedgerEntry>(input: {
  closings: ReadonlyArray<C>;
  entries: ReadonlyArray<E>;
  /** Branch ids in display order with their current targets. */
  branches: ReadonlyArray<{ id: string; target_amount: number }>;
}): LedgerDay<C, E>[] {
  const days = new Map<string, Map<string, { closing: C | null; entries: E[] }>>();
  const slot = (date: string, branchId: string) => {
    let day = days.get(date);
    if (!day) days.set(date, (day = new Map()));
    let item = day.get(branchId);
    if (!item) day.set(branchId, (item = { closing: null, entries: [] }));
    return item;
  };
  for (const closing of input.closings) slot(closing.closing_date, closing.branch_id).closing = closing;
  for (const entry of input.entries) slot(entry.entry_date, entry.branch_id).entries.push(entry);

  const order = new Map(input.branches.map((branch, index) => [branch.id, index]));
  const targets = new Map(input.branches.map((branch) => [branch.id, branch.target_amount]));
  return [...days.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([date, day]) => {
      const branches = [...day.entries()]
        .sort(([a], [b]) => (order.get(a) ?? 999) - (order.get(b) ?? 999))
        .map(([branchId, item]) => {
          const total = item.closing
            ? Number(item.closing.closing_balance)
            : item.entries.reduce((sum, entry) => sum + (Number(entry.income) || 0) - (Number(entry.expense) || 0), 0);
          const target = item.closing ? Number(item.closing.target_amount) : (targets.get(branchId) ?? 0);
          return { branchId, closing: item.closing, entries: item.entries, ...capitalSplit(total, target) };
        });
      const summary = {
        incomeTotal: round2(branches.reduce((sum, b) => sum + b.incomeTotal, 0)),
        profit: round2(branches.reduce((sum, b) => sum + b.profit, 0)),
        remaining: round2(branches.reduce((sum, b) => sum + b.remaining, 0)),
      };
      return { date, branches, summary };
    });
}
