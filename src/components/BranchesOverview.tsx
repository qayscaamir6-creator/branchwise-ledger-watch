import { useMemo } from "react";
import { useDailyClosings } from "@/hooks/useDailyClosings";
import { effectiveBalance } from "@/lib/reconciliation";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { BranchDto } from "@/lib/accounting.functions";
import { branchColor } from "@/lib/branch-colors";
import { BranchBadge } from "./BranchBadge";
import { balanceStatus, computeTotals, formatEntryDate, formatMoney } from "@/lib/format";

interface BranchesOverviewProps {
  branches: BranchDto[];
  ownBranchId: string;
  currencyCode: string;
}

/** Read-only live view of every branch: balance, target status and the latest transactions. */
export function BranchesOverview({ branches, ownBranchId, currencyCode }: BranchesOverviewProps) {
  const { latest } = useDailyClosings();
  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["all-branch-entries"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accounting_entries")
        .select("id, branch_id, entry_date, income, expense, created_at")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  const nameById = useMemo(() => new Map(branches.map((b) => [b.id, b.name])), [branches]);

  const summaries = useMemo(
    () =>
      branches.map((branch) => {
        const totals = computeTotals(
          entries
            .filter((e) => e.branch_id === branch.id)
            .map((e) => ({ income: Number(e.income), expense: Number(e.expense) })),
        );
        return { branch, net: effectiveBalance(latest.get(branch.id), totals.net) };
      }),
    [branches, entries, latest],
  );

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Waa la soo dejinayaa...</p>;
  }

  return (
    <div className="space-y-6">
      <section className="space-y-2.5">
        <div>
          <h2 className="text-base font-semibold text-foreground">Haraaga dhammaan meheradaha</h2>
          <p className="text-xs text-muted-foreground">Akhris keliya — si toos ah ayuu isu cusboonaysiiyaa.</p>
        </div>
        <ul className="grid grid-cols-2 gap-2.5">
          {summaries.map(({ branch, net }) => {
            const status = balanceStatus(net, branch.target_amount);
            const tone =
              status === "below"
                ? "border-expense bg-expense-soft"
                : status === "above"
                  ? "border-income bg-income-soft"
                  : "border-border bg-card";
            return (
              <li
                key={branch.id}
                data-branch-card={branch.name}
                data-balance-status={status}
                className={`min-w-0 rounded-xl border-2 p-3 ${tone}`}
              >
                <p className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 text-sm font-semibold">
                  <BranchBadge branchNumber={branch.branch_number} name={branch.name} size="sm" />
                  <span className="min-w-0 break-words" style={{ color: branchColor(branch.branch_number) }}>
                    {branch.name}
                    {branch.id === ownBranchId && <span className="font-medium text-muted-foreground"> (adiga)</span>}
                  </span>
                </p>
                <p className="mt-1 text-base font-bold tabular-nums text-foreground">{formatMoney(net, currencyCode)}</p>
                {status !== "none" && (
                  <p
                    className={`mt-0.5 text-[11px] font-semibold ${
                      status === "below" ? "text-expense" : status === "above" ? "text-income" : "text-muted-foreground"
                    }`}
                  >
                    {status === "below" ? "🚨 Ka hooseeya xadka" : status === "above" ? "🎉 Ka badan xadka" : "Xadka ayuu joogaa"}
                  </p>
                )}
                <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                  Xadka: {formatMoney(branch.target_amount, currencyCode)}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-semibold text-foreground">Xisaabihii ugu dambeeyay</h2>
        {entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Weli wax xisaab ah lama soo dirin.
          </div>
        ) : (
          <ul className="space-y-2">
            {entries.slice(0, 15).map((entry) => (
              <li
                key={entry.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-foreground">{nameById.get(entry.branch_id) ?? "Meherad"}</p>
                  <p className="text-[11px] text-muted-foreground">{formatEntryDate(entry.entry_date)}</p>
                </div>
                <div className="shrink-0 text-right text-xs font-semibold tabular-nums">
                  <p className="text-income">+{formatMoney(Number(entry.income), currencyCode)}</p>
                  <p className="text-expense">-{formatMoney(Number(entry.expense), currencyCode)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
