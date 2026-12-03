export function formatMoney(amount: number, currency = "USD"): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = Math.abs(safe).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = safe < 0 ? "-" : "";
  if (currency === "USD") return `${sign}$${formatted}`;
  return `${sign}${formatted} ${currency}`;
}

export function normalizeE164Digits(input: string): string {
  return input.replace(/\D/g, "");
}

export function isValidWhatsAppDigits(digits: string): boolean {
  return /^\d{8,15}$/.test(digits);
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatEntryDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function computeTotals(entries: ReadonlyArray<{ income: number; expense: number }>) {
  let income = 0;
  let expense = 0;
  for (const e of entries) {
    income += Number(e.income) || 0;
    expense += Number(e.expense) || 0;
  }
  return { income, expense, net: income - expense };
}