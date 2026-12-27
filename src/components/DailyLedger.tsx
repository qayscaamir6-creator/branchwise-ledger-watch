import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { branchColor } from "@/lib/branch-colors";
import { formatEntryDate, formatMoney } from "@/lib/format";
import { groupLedgerByDay } from "@/lib/reconciliation";
import { BranchBadge, ShiftTag } from "./BranchBadge";
import { BranchEntryRow, type BranchEntry } from "./BranchEntryRow";

export type LedgerEntryRow = BranchEntry & { branch_id: string };

interface DailyLedgerProps {
  ctx: UserContextDto;
  /** A branch's own ledger; omitted for the Admin, who sees every branch. */
  branchId?: string;
  entries: ReadonlyArray<LedgerEntryRow>;
  isLoading: boolean;
  /** Admin only. */
  onDeleteEntry?: (id: string) => void;
  /** Aragti Keliya: the correct and delete buttons stay visible but greyed out. */
  readOnly?: boolean;
}

/** Every day's submitted figures with the daily summary footer underneath. */
export function DailyLedger({ ctx, branchId, entries, isLoading, onDeleteEntry, readOnly = false }: DailyLedgerProps) {
  const { data: closings = [], isLoading: closingsLoading } = useQuery({
    // Shares the "daily-closings" prefix so the realtime channel refreshes it.
    queryKey: ["daily-closings", "history", branchId ?? "all"],
    queryFn: async () => {
      let query = supabase
        .from("daily_closings")
        .select("id, branch_id, closing_date, closing_balance, submitted_amount, deducted_amount, target_amount, notes, shift")
        .order("closing_date", { ascending: false })
        .limit(branchId ? 120 : 600);
      if (branchId) query = query.eq("branch_id", branchId);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []).map((row) => ({ ...row, closing_balance: Number(row.closing_balance), target_amount: Number(row.target_amount) }));
    },
  });

  const branchById = useMemo(() => new Map(ctx.branches.map((b) => [b.id, b])), [ctx.branches]);
  const days = useMemo(() => groupLedgerByDay({ closings, entries, branches: ctx.branches }), [closings, entries, ctx.branches]);
  const showBranch = !branchId;

  if (isLoading || closingsLoading) return <p className="text-sm text-muted-foreground">Waa la soo dejinayaa...</p>;
  if (days.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        Weli wax xisaab ah laguma soo dirin.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {days.map((day) => (
        <article key={day.date} data-ledger-day={day.date} className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-border bg-muted px-3 py-2">
            <h3 className="text-sm font-bold tabular-nums text-foreground">{formatEntryDate(day.date)}</h3>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Xisaabtii la Diray</p>
          </header>

          <ul className="divide-y divide-border">
            {day.branches.map((item) => {
              const branch = branchById.get(item.branchId);
              return (
                <li key={item.branchId} className="space-y-2 px-3 py-2.5">
                  {item.closing && (
                    <div data-testid="closing-line">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                        <div className="min-w-0 space-y-1">
                          {showBranch && branch && (
                            <p className="flex items-center gap-1.5 text-sm font-bold">
                              <BranchBadge branchNumber={branch.branch_number} name={branch.name} size="sm" />
                              <span className="min-w-0 break-words" style={{ color: branchColor(branch.branch_number) }}>{branch.name}</span>
                            </p>
                          )}
                          <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
                            <span>Xisaabta xidhitaanka</span>
                            <ShiftTag shift={item.closing.shift} />
                          </p>
                        </div>
                        <p className="shrink-0 text-base font-extrabold tabular-nums text-foreground">{formatMoney(item.closing.closing_balance, ctx.currencyCode)}</p>
                      </div>
                      {Number(item.closing.deducted_amount) > 0 && (
                        <p data-testid="closing-deduction" className="mt-1 text-xs font-semibold tabular-nums text-muted-foreground">
                          Soo gudbiyay {formatMoney(Number(item.closing.submitted_amount ?? item.closing.closing_balance), ctx.currencyCode)} • <span className="text-expense">Laga jaray −{formatMoney(Number(item.closing.deducted_amount), ctx.currencyCode)}</span>
                        </p>
                      )}
                      {item.closing.notes && <p className="mt-1 break-words text-sm text-foreground">{item.closing.notes}</p>}
                    </div>
                  )}
                  {item.entries.map((entry) => (
                    <BranchEntryRow
                      key={entry.id}
                      entry={entry}
                      currencyCode={ctx.currencyCode}
                      readOnly={readOnly}
                      {...(showBranch ? { branchName: branch?.name ?? "Meherad" } : {})}
                      {...(onDeleteEntry ? { onDelete: () => onDeleteEntry(entry.id) } : {})}
                    />
                  ))}
                </li>
              );
            })}
          </ul>

          <footer data-testid="day-summary" className="space-y-1.5 border-t-2 border-foreground/30 bg-muted px-3 py-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Wadarta Maalinta</p>
            <dl className="space-y-1.5 text-sm">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                <dt className="font-semibold text-foreground">Income Guud <span className="font-normal text-muted-foreground">(Raasamaal + Faa'iido)</span></dt>
                <dd className="font-bold tabular-nums text-foreground" data-testid="day-income">{formatMoney(day.summary.incomeTotal, ctx.currencyCode)}</dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                <dt className="font-semibold text-foreground">Faa'iidada Laga Jaray <span className="font-normal text-muted-foreground">(- Profit)</span></dt>
                <dd className={`font-bold tabular-nums ${day.summary.profit > 0 ? "text-income" : "text-muted-foreground"}`} data-testid="day-profit">
                  {day.summary.profit > 0 ? "-" : ""}{formatMoney(day.summary.profit, ctx.currencyCode)}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-t border-border pt-1.5">
                <dt className="font-bold text-foreground">Raasamaalka Soo Hadhay</dt>
                <dd className="text-base font-extrabold tabular-nums text-foreground" data-testid="day-remaining">{formatMoney(day.summary.remaining, ctx.currencyCode)}</dd>
              </div>
            </dl>
          </footer>
        </article>
      ))}
    </div>
  );
}
