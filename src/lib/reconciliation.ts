/** Browser-safe rules for the daily reconciliation sheet (Shaxda Xisaabta Maalinlaha ah). */

export type SheetRow = { branchId: string; name: string; target: number; closing: number | null };
export type DifferenceStatus = "above" | "equal" | "below";
export const TOTAL_ROW_NAME = "WADARTA GUUD";

const round2 = (value: number) => Math.round(value * 100) / 100;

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
  const complete = rows.length > 0 && rows.every((row) => row.closing !== null);
  const net = round2(closingTotal - targetTotal);
  return { targetTotal, closingTotal, net, complete };
}

/** Every missing amount: each row below its target, plus the grand total when at least one row is filled and it is short. */
export function sheetDeficits(rows: ReadonlyArray<SheetRow>): { name: string; missing: number }[] {
  const list: { name: string; missing: number }[] = [];
  for (const row of rows) {
    if (row.closing === null) continue;
    const difference = closingDifference(row.closing, row.target);
    if (difference < 0) list.push({ name: row.name, missing: -difference });
  }
  const totals = sheetTotals(rows);
  if (rows.some((row) => row.closing !== null) && totals.closingTotal < totals.targetTotal) {
    list.push({ name: TOTAL_ROW_NAME, missing: round2(totals.targetTotal - totals.closingTotal) });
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

export type ClosingRow = { branch_id: string; closing_date: string; closing_balance: number };

/** The newest closing per branch; it is that branch's current balance. */
export function latestClosings<T extends ClosingRow>(closings: ReadonlyArray<T>): Map<string, T> {
  const map = new Map<string, T>();
  for (const row of closings) {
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
export function buildDailyReport(input: { date: string; rows: ReadonlyArray<SheetRow>; commission: number; notes: string }): string {
  const [y, m, d] = input.date.split("-");
  const totals = sheetTotals(input.rows);
  const profit = profitSummary(input.rows, input.commission);
  const deficits = sheetDeficits(input.rows);
  const lines = [
    "*SULDAAN SMART — Warbixinta Xisaabta Maalinlaha ah*",
    `Taariikhda: ${d ?? ""}/${m ?? ""}/${y ?? ""}`,
    "",
    ...input.rows.map((row) =>
      row.closing === null
        ? `${row.name}: — (Laga rabo ${formatSheetMoney(row.target)})`
        : `${row.name}: ${formatSheetMoney(row.closing)} (Laga rabo ${formatSheetMoney(row.target)}) → ${formatDifference(closingDifference(row.closing, row.target))}`,
    ),
    "",
    `*${TOTAL_ROW_NAME}*: ${formatSheetMoney(totals.closingTotal)} (Laga rabo ${formatSheetMoney(totals.targetTotal)}) → ${formatDifference(totals.net)}`,
    "",
    `TOTAL PROFIT (Faa'iidada Guud): ${formatSheetMoney(profit.totalProfit)}`,
    `Masaariifta / Commission-ka Shaqaalaha: ${formatSheetMoney(profit.commission)}`,
    `Faa'iidada Nadiifta ah (Net Profit): ${formatSheetMoney(profit.netProfit)}`,
  ];
  if (deficits.length > 0) {
    lines.push("", "🚨 DIGNIIN: Lacag ayaa ka dhiman xisaabta!", ...deficits.map((item) => `- ${item.name}: ${formatSheetMoney(item.missing)}`));
  }
  if (input.notes.trim()) lines.push("", `Faahfaahin: ${input.notes.trim()}`);
  return lines.join("\n");
}

/** Admin edits every closing; a branch edits its own row only. */
export function canWriteClosing(isAdmin: boolean, ownBranchId: string | null, rowBranchId: string): boolean {
  return isAdmin || (ownBranchId !== null && ownBranchId === rowBranchId);
}
