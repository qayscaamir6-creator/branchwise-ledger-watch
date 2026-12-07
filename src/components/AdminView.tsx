import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { balanceStatus, computeTotals, formatEntryDate, formatMoney } from "@/lib/format";
import {
  ACCOUNTING_CATEGORIES,
  computeCategoryTotals,
  nonZeroCategories,
  parseCategoryAmounts,
} from "@/lib/categories";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { VoiceNotePlayer } from "./VoiceNotePlayer";
import { AdminAccountsTab } from "./AdminAccountsTab";
import { MessagesPanel, UnreadBadge } from "./MessagesPanel";
import { useMessaging } from "@/hooks/useMessaging";

interface AdminViewProps {
  ctx: UserContextDto;
  onSignOut: () => void;
}

export function AdminView({ ctx, onSignOut }: AdminViewProps) {
  const queryClient = useQueryClient();
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const messaging = useMessaging(ctx);

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["admin-all-entries"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accounting_entries")
        .select("id, branch_id, entry_date, income, expense, notes, category_amounts, voice_note_path, voice_note_duration_sec, created_at")
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  const branchMap = useMemo(() => new Map(ctx.branches.map((b) => [b.id, b])), [ctx.branches]);

  const grandTotals = useMemo(
    () => computeTotals(entries.map((e) => ({ income: Number(e.income), expense: Number(e.expense) }))),
    [entries],
  );

  const branchSummaries = useMemo(() => {
    return ctx.branches.map((b) => {
      const branchEntries = entries.filter((e) => e.branch_id === b.id);
      const totals = computeTotals(branchEntries.map((e) => ({ income: Number(e.income), expense: Number(e.expense) })));
      return { branch: b, count: branchEntries.length, ...totals };
    });
  }, [ctx.branches, entries]);

  const visibleEntries = useMemo(
    () => (selectedBranchId === "all" ? entries : entries.filter((e) => e.branch_id === selectedBranchId)),
    [entries, selectedBranchId],
  );

  const categoryTotals = useMemo(() => computeCategoryTotals(visibleEntries), [visibleEntries]);

  const handleDeleteEntry = async (id: string) => {
    const { error } = await supabase.from("accounting_entries").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Xisaabta waa la tirtiray.");
    await queryClient.invalidateQueries({ queryKey: ["admin-all-entries"] });
  };

  return (
    <div className="min-h-screen bg-background pb-12">
      <header className="sticky top-0 z-10 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">Suldaan Smart • Admin</p>
            <h1 className="text-lg font-bold text-foreground">Xisaabaadka {ctx.branches.length}-da Meheradood</h1>
          </div>
          <Button variant="ghost" size="sm" onClick={onSignOut} className="gap-1.5 text-muted-foreground">
            <LogOut className="h-4 w-4" />
            Ka bax
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-5">
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Wadarta Soo Gashay ({ctx.branches.length} Meheradood)</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-income">
              {formatMoney(grandTotals.income, ctx.currencyCode)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Wadarta Baxday ({ctx.branches.length} Meheradood)</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-expense">
              {formatMoney(grandTotals.expense, ctx.currencyCode)}
            </p>
          </div>
          <div className="rounded-xl border border-primary/25 bg-accent/50 p-4">
            <p className="text-xs font-medium text-accent-foreground">Isku Darka Guud (Haraaga)</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
              {formatMoney(grandTotals.net, ctx.currencyCode)}
            </p>
          </div>
        </section>

        <Tabs defaultValue="ledger" className="space-y-5">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="ledger">Xisaabaadka</TabsTrigger>
            <TabsTrigger value="accounts">Akoonnada</TabsTrigger>
            <TabsTrigger value="messages" className="gap-1.5">
              Fariimaha
              <UnreadBadge count={messaging.unreadTotal} />
            </TabsTrigger>
          </TabsList>

          <TabsContent value="ledger" className="space-y-5">
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">Kala dooro Meherad</h2>
                {selectedBranchId !== "all" && (
                  <Button type="button" variant="link" size="sm" onClick={() => setSelectedBranchId("all")} className="h-auto p-0 text-xs">
                    Muuji dhammaan
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {branchSummaries.map(({ branch, income, expense, net, count }) => {
                  const active = selectedBranchId === branch.id;
                  const status = balanceStatus(net, branch.target_amount);
                  const tone =
                    status === "below"
                      ? "border-expense bg-expense-soft"
                      : status === "above"
                        ? "border-income bg-income-soft"
                        : "border-border bg-card hover:border-primary/40";
                  return (
                    <button
                      key={branch.id}
                      type="button"
                      onClick={() => setSelectedBranchId(active ? "all" : branch.id)}
                      aria-pressed={active}
                      data-balance-status={status}
                      className={`rounded-xl border-2 p-3 text-left transition-colors ${tone} ${active ? "ring-2 ring-primary" : ""}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-sm font-semibold text-foreground">{branch.name}</span>
                        <span className="text-[11px] tabular-nums text-muted-foreground">{count}</span>
                      </div>
                      <p className="mt-1.5 text-base font-bold tabular-nums text-foreground">
                        {formatMoney(net, ctx.currencyCode)}
                      </p>
                      {status !== "none" && (
                        <p className={`mt-0.5 text-[11px] font-semibold ${status === "below" ? "text-expense" : status === "above" ? "text-income" : "text-muted-foreground"}`}>
                          {status === "below" ? "🚨 Ka hooseeya xadka" : status === "above" ? "🎉 Ka badan xadka" : "Xadka ayuu joogaa"}
                          <span className="font-medium tabular-nums text-muted-foreground"> • {formatMoney(branch.target_amount, ctx.currencyCode)}</span>
                        </p>
                      )}
                      <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums">
                        <span className="text-income">+{formatMoney(income, ctx.currencyCode)}</span>
                        <span className="text-expense">-{formatMoney(expense, ctx.currencyCode)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-foreground">
                Wadarta Qaybaha
                {selectedBranchId !== "all" && ` — ${branchMap.get(selectedBranchId)?.name ?? ""}`}
              </h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {ACCOUNTING_CATEGORIES.map((category) => (
                  <div key={category.key} className="rounded-xl border border-border bg-card p-3">
                    <p className="truncate text-xs font-medium text-muted-foreground">{category.label}</p>
                    <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                      {formatMoney(categoryTotals[category.key], ctx.currencyCode)}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-foreground">
                {selectedBranchId === "all"
                  ? "Dhammaan Diiwaanka Xisaabaadka"
                  : `Diiwaanka ${branchMap.get(selectedBranchId)?.name ?? ""}`}
              </h2>
              {isLoading ? (
                <p className="text-sm text-muted-foreground">Waa la soo dejinayaa...</p>
              ) : visibleEntries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                  Weli wax xisaab ah laguma soo dirin qaybtan.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visibleEntries.map((entry) => {
                    const bName = branchMap.get(entry.branch_id)?.name ?? "Meherad";
                    const inc = Number(entry.income);
                    const exp = Number(entry.expense);
                    const entryCategories = nonZeroCategories(parseCategoryAmounts(entry.category_amounts));
                    return (
                      <div key={entry.id} className="rounded-xl border border-border bg-card p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">
                              {bName}
                            </span>
                            <span className="text-xs text-muted-foreground">{formatEntryDate(entry.entry_date)}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-sm font-semibold tabular-nums text-income">
                              +{formatMoney(inc, ctx.currencyCode)}
                            </span>
                            <span className="text-sm font-semibold tabular-nums text-expense">
                              -{formatMoney(exp, ctx.currencyCode)}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={() => handleDeleteEntry(entry.id)}
                              aria-label="Tirtir xisaabta"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                        {entryCategories.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {entryCategories.map((category) => (
                              <span
                                key={category.key}
                                className="rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-accent-foreground"
                              >
                                {category.label} {formatMoney(category.amount, ctx.currencyCode)}
                              </span>
                            ))}
                          </div>
                        )}
                        {entry.notes && <p className="mt-1.5 text-sm text-foreground">{entry.notes}</p>}
                        {entry.voice_note_path && (
                          <VoiceNotePlayer path={entry.voice_note_path} durationSec={entry.voice_note_duration_sec} />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </TabsContent>

          <TabsContent value="accounts">
            <AdminAccountsTab ctx={ctx} />
          </TabsContent>

          <TabsContent value="messages">
            <MessagesPanel messaging={messaging} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}