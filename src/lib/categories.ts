export const ACCOUNTING_CATEGORIES = [
  { key: "suldaan", label: "Suldaan" },
  { key: "buundo", label: "Buundo" },
  { key: "888star", label: "888Star" },
  { key: "betwinner", label: "BetWinner" },
  { key: "winwin", label: "WinWin" },
  { key: "melbet", label: "MelBet" },
  { key: "suld_dbbet", label: "Suld DBBet" },
] as const;

export type CategoryKey = (typeof ACCOUNTING_CATEGORIES)[number]["key"];
export type CategoryAmounts = Record<CategoryKey, number>;

export function round2(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function emptyCategoryAmounts(): CategoryAmounts {
  const out = {} as CategoryAmounts;
  for (const category of ACCOUNTING_CATEGORIES) {
    out[category.key] = 0;
  }
  return out;
}

/** Wadarta 7-da qaybood — isla xisaabta server-ka iyo UI-ga. */
export function sumCategoryAmounts(amounts: Partial<Record<string, number>> | null | undefined): number {
  if (!amounts) return 0;
  let total = 0;
  for (const category of ACCOUNTING_CATEGORIES) {
    const value = amounts[category.key];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      total += value;
    }
  }
  return round2(total);
}

/** Safe read of the jsonb column coming back from the database. */
export function parseCategoryAmounts(raw: unknown): CategoryAmounts {
  const out = emptyCategoryAmounts();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const record = raw as Record<string, unknown>;
  for (const category of ACCOUNTING_CATEGORIES) {
    const value = Number(record[category.key]);
    out[category.key] = Number.isFinite(value) && value > 0 ? round2(value) : 0;
  }
  return out;
}

export function computeCategoryTotals(
  rows: ReadonlyArray<{ category_amounts?: unknown }>,
): CategoryAmounts {
  const out = emptyCategoryAmounts();
  for (const row of rows) {
    const parsed = parseCategoryAmounts(row.category_amounts);
    for (const category of ACCOUNTING_CATEGORIES) {
      out[category.key] = round2(out[category.key] + parsed[category.key]);
    }
  }
  return out;
}

export function nonZeroCategories(amounts: CategoryAmounts) {
  return ACCOUNTING_CATEGORIES.map((category) => ({
    key: category.key,
    label: category.label,
    amount: amounts[category.key],
  })).filter((entry) => entry.amount > 0);
}

/** Shape used when writing the jsonb column. */
export function categoryAmountsAsJson(amounts: CategoryAmounts): Record<string, number> {
  const out: Record<string, number> = {};
  for (const category of ACCOUNTING_CATEGORIES) {
    out[category.key] = amounts[category.key];
  }
  return out;
}
