import { StopAlarmBar } from "@/components/AlarmControls";
import { RefreshAppButton } from "@/components/RefreshAppButton";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Clock3, LogOut, MessageSquare, ShieldCheck, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import suldaanLogo from "@/assets/suldaan-smart-logo.jpg.asset.json";
import type { UserContextDto } from "@/lib/accounting.functions";
import { balanceStatus, computeTotals, formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BranchEntryRow } from "./BranchEntryRow";
import { AdminAccountsTab } from "./AdminAccountsTab";
import { AdminAttendanceTab } from "./AdminAttendanceTab";
import { AdminAuditTab } from "./AdminAuditTab";
import { MessagesPanel, UnreadBadge } from "./MessagesPanel";
import { BranchBadge } from "./BranchBadge";
import { branchColor } from "@/lib/branch-colors";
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
        .select("id, branch_id, entry_date, income, expense, notes, voice_note_path, voice_note_duration_sec, created_at")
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

  const handleDeleteEntry = async (id: string) => {
    const { error } = await supabase.from("accounting_entries").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Xisaabta waa la tirtiray.");
    await queryClient.invalidateQueries({ queryKey: ["admin-all-entries"] });
    await queryClient.invalidateQueries({ queryKey: ["audit-log"] });
  };

  return (
    <div className="min-h-screen bg-background pb-12">
      <header className="sticky top-0 z-10 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src={suldaanLogo.url}
              alt=""
              className="h-12 w-12 shrink-0 rounded-xl border border-border object-cover sm:h-14 sm:w-14"
            />
            <div className="min-w-0">
              <h1 className={`font-extrabold uppercase leading-tight tracking-tight text-primary sm:text-2xl ${ctx.isMainAdmin ? "text-xl" : "text-base"}`}>
                {ctx.isMainAdmin ? "SULDAAN SMART • ADMIN" : "SULDAAN SMART • MAAMULAHA SHAQADA & SHAQAALAHA"}
              </h1>
              <p className="text-[11px] font-semibold uppercase leading-tight tracking-wide text-muted-foreground sm:text-xs">XISAABAADKA SHIRKADDA SULDAAN ONLINE BUSINESS</p>
              {ctx.adminLabel && (
                <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] font-semibold text-foreground" data-testid="admin-label">
                  <span className={`whitespace-nowrap rounded-md px-2 py-0.5 ${ctx.isMainAdmin ? "bg-navy text-navy-foreground" : "border border-gold bg-gold-soft text-xs font-bold text-gold-foreground shadow-xs"}`}>{ctx.isMainAdmin ? ctx.adminLabel : `⭐ ${ctx.adminLabel}`}</span>
                  {ctx.fullName ? <span className="min-w-0 truncate text-muted-foreground">{ctx.fullName}</span> : null}
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center">
            <RefreshAppButton />
            <Button variant="ghost" size="sm" onClick={onSignOut} className="gap-1.5 px-2 text-muted-foreground">
              <LogOut className="h-4 w-4" />
              Ka bax
            </Button>
          </div>
        </div>
        <div className="mx-auto max-w-5xl">
          <StopAlarmBar />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-5">
        <section aria-label="Soo koobidda xisaabaadka" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="admin-summary admin-summary-income rounded-lg border p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="admin-summary-icon flex h-8 w-8 items-center justify-center rounded-lg"><ArrowDownLeft className="h-4 w-4" aria-hidden="true" /></span>
              <span className="text-[10px] font-semibold text-muted-foreground">{ctx.branches.length} Meheradood</span>
            </div>
            <p className="text-xs font-medium text-muted-foreground">Wadarta Soo Gashay</p>
            <p className="mt-1 break-words text-xl font-bold tabular-nums text-income sm:text-2xl">
              {formatMoney(grandTotals.income, ctx.currencyCode)}
            </p>
          </div>
          <div className="admin-summary admin-summary-expense rounded-lg border p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="admin-summary-icon flex h-8 w-8 items-center justify-center rounded-lg"><ArrowUpRight className="h-4 w-4" aria-hidden="true" /></span>
              <span className="text-[10px] font-semibold text-muted-foreground">{ctx.branches.length} Meheradood</span>
            </div>
            <p className="text-xs font-medium text-muted-foreground">Wadarta Baxday</p>
            <p className="mt-1 break-words text-xl font-bold tabular-nums text-expense sm:text-2xl">
              {formatMoney(grandTotals.expense, ctx.currencyCode)}
            </p>
          </div>
          <div className="admin-summary admin-summary-net col-span-2 rounded-lg border p-3.5 sm:col-span-1">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="admin-summary-icon flex h-8 w-8 items-center justify-center rounded-lg"><Wallet className="h-4 w-4" aria-hidden="true" /></span>
              <span className="text-[10px] font-semibold">SULDAAN SMART</span>
            </div>
            <p className="text-xs font-medium">Isku Darka Guud (Haraaga)</p>
            <p className="mt-1 break-words text-2xl font-bold tabular-nums">
              {formatMoney(grandTotals.net, ctx.currencyCode)}
            </p>
          </div>
        </section>

        <Tabs defaultValue="ledger" className="space-y-5">
          <TabsList aria-label="Qaybaha maamulka" className="admin-navigation grid h-auto w-full grid-cols-3 gap-2 bg-transparent p-0 sm:grid-cols-5">
            <TabsTrigger value="ledger" className="admin-nav-item admin-nav-ledger"><Wallet aria-hidden="true" /><span>Xisaabaadka</span></TabsTrigger>
            <TabsTrigger value="attendance" className="admin-nav-item admin-nav-attendance"><Clock3 aria-hidden="true" /><span>Xaadiriska</span></TabsTrigger>
            <TabsTrigger value="messages" className="admin-nav-item admin-nav-messages">
              <MessageSquare aria-hidden="true" />
              <span className="flex items-center gap-1">Fariimaha <UnreadBadge count={messaging.unreadTotal} /></span>
            </TabsTrigger>
            <TabsTrigger value="accounts" className="admin-nav-item admin-nav-accounts"><Users aria-hidden="true" /><span>Akoonnada</span></TabsTrigger>
            <TabsTrigger value="audit" className="admin-nav-item admin-nav-audit col-span-2 sm:col-span-1"><ShieldCheck aria-hidden="true" /><span>Diiwaanka Falalka</span></TabsTrigger>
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
                      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5">
                        <BranchBadge branchNumber={branch.branch_number} name={branch.name} size="sm" />
                        <span className="truncate text-sm font-semibold" style={{ color: branchColor(branch.branch_number) }}>{branch.name}</span>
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
                  Weli wax xisaab ah laguma soo dirin.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visibleEntries.map((entry) => (
                    <BranchEntryRow
                      key={entry.id}
                      entry={entry}
                      currencyCode={ctx.currencyCode}
                      branchName={branchMap.get(entry.branch_id)?.name ?? "Meherad"}
                      onDelete={() => handleDeleteEntry(entry.id)}
                    />
                  ))}
                </div>
              )}
            </section>
          </TabsContent>

          <TabsContent value="attendance">
            <AdminAttendanceTab ctx={ctx} />
          </TabsContent>

          <TabsContent value="accounts">
            <AdminAccountsTab ctx={ctx} />
          </TabsContent>

          <TabsContent value="audit">
            <AdminAuditTab />
          </TabsContent>

          <TabsContent value="messages">
            <MessagesPanel messaging={messaging} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}