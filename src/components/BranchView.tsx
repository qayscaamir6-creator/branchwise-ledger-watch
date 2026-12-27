import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Calculator, Clock, LogOut, MessageSquare, ScrollText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import suldaanLogo from "@/assets/suldaan-smart-logo.jpg.asset.json";
import type { UserContextDto } from "@/lib/accounting.functions";
import { balanceStatus, computeTotals, formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { DailyLedger } from "./DailyLedger";
import { AttendanceCard } from "./AttendanceCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MessagesPanel, UnreadBadge } from "./MessagesPanel";
import { useMessaging } from "@/hooks/useMessaging";
import { useMessagesDeepLink } from "@/hooks/useMessagesDeepLink";
import { PushBanner } from "./PushBanner";
import { ReconciliationSheet } from "./ReconciliationSheet";
import { useDailyClosings } from "@/hooks/useDailyClosings";
import { effectiveBalance } from "@/lib/reconciliation";
import { AppUpdateButton } from "./AppUpdateButton";
import { SlshWithdrawalTab } from "./SlshWithdrawalTab";
import { ThemeToggle } from "./ThemeToggle";
import { ShiftEnforcement } from "./ShiftEnforcement";
import { CompanyRulesTab } from "./CompanyRulesTab";
import { useFeatures } from "@/hooks/useFeatures";
import { BusinessModules } from "./BusinessModules";
import { MyFileCard } from "./MyFileCard";
import { CashierCard } from "./CashierCard";

const TAB_COLUMNS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3" };
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "./ui/dialog";

interface BranchViewProps {
  ctx: UserContextDto;
  onSignOut: () => void;
}

export function BranchView({ ctx, onSignOut }: BranchViewProps) {
  if (!ctx.branch) return null;
  return <AssignedBranchView ctx={ctx} branch={ctx.branch} onSignOut={onSignOut} />;
}

function AssignedBranchView({ ctx, branch, onSignOut }: BranchViewProps & { branch: NonNullable<UserContextDto["branch"]> }) {
  const { latest } = useDailyClosings();
  const messaging = useMessaging(ctx);
  const { tab, setTab, openThread, tabsRef } = useMessagesDeepLink("ledger");
  /** A missed report deadline leaves only the daily sheet usable until that report is sent. */
  const [reportLockDate, setReportLockDate] = useState<string | null>(null);
  const features = useFeatures(ctx);
  const lv = features.level;
  const show = { ledger: lv("ledger") !== "off", attendance: lv("attendance") !== "off", messages: lv("messages") !== "off" };
  const openTabs = (["ledger", "attendance", "messages"] as const).filter((key) => show[key]);
  // The report deadline lock only applies while this account may use both attendance and the daily sheet.
  const reportLocked = reportLockDate !== null && show.ledger && show.attendance;
  const activeTab = reportLocked ? "ledger" : (openTabs as ReadonlyArray<string>).includes(tab) ? tab : (openTabs[0] ?? "");

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["branch-entries", branch.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accounting_entries")
        .select("id, branch_id, entry_date, income, expense, notes, voice_note_path, voice_note_duration_sec, created_at, shift")
        .eq("branch_id", branch.id)
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const totals = computeTotals(entries.map((e) => ({ income: Number(e.income), expense: Number(e.expense) })));

  const currentBalance = effectiveBalance(latest.get(branch.id), totals.net);
  const status = isLoading ? "none" : balanceStatus(currentBalance, branch.target_amount);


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
              <h1 className="text-xl leading-tight font-extrabold uppercase tracking-tight text-primary sm:text-2xl">SULDAAN SMART</h1>
              <p className="text-[11px] font-semibold uppercase leading-tight tracking-wide text-muted-foreground sm:text-xs">XISAABAADKA SHIRKADDA SULDAAN ONLINE BUSINESS</p>
              <p data-testid="branch-account-badge" className="mt-1 inline-block max-w-full break-words rounded-md bg-royal px-2 py-1 text-[11px] font-extrabold uppercase leading-tight tracking-wide text-royal-foreground sm:text-xs">AKOONKA MEHERADDA • {branch.name}</p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center">
          <ThemeToggle />
          <Button variant="ghost" size="sm" onClick={onSignOut} className="gap-1.5 text-muted-foreground">
            <LogOut className="h-4 w-4" />
            Ka bax
          </Button>
          </div>
        </div>
        <div className="mx-auto flex max-w-5xl justify-end px-4 pb-2">
          <AppUpdateButton />
        </div>
        {lv("rules") !== "off" && <div className="mx-auto max-w-5xl px-4 pb-3">
          <Dialog>
            <DialogTrigger asChild>
              <Button data-theme="rules" className="dashboard-action h-auto w-full justify-start gap-3 px-4 py-3">
                <ScrollText className="h-7 w-7 shrink-0" aria-hidden="true" />
                <span className="min-w-0 text-left">
                  <span className="block text-sm font-extrabold">Xeerarka Shirkadda</span>
                  <span className="block text-xs font-medium">Shuruudaha shaqada • Akhris keliya</span>
                </span>
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>Xeerarka Shirkadda</DialogTitle>
                <DialogDescription>Shaqaaluhu way akhrin karaan. Admin Guud iyo Maamulaha Shaqada oo keliya ayaa wax ka beddeli kara.</DialogDescription>
              </DialogHeader>
              <CompanyRulesTab ctx={ctx} />
            </DialogContent>
          </Dialog>
        </div>}
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-5">
        <PushBanner />
        {!features.ready && !features.failed && <p className="text-sm text-muted-foreground">Qaybaha waa la soo dejinayaa…</p>}
        {features.failed && <p role="alert" className="rounded-xl border border-destructive px-3 py-3 text-sm font-semibold text-destructive">Awoodaha akoonkan lama soo dejin karin. Fadlan dib u fur app-ka.</p>}
        {lv("my-file") !== "off" && <MyFileCard userId={ctx.userId} readOnly={lv("my-file") !== "full"} />}
        <BusinessModules features={features} />
        {show.attendance && <ShiftEnforcement branch={branch} currencyCode={ctx.currencyCode} lockEnabled={lv("attendance") === "full"} onReportLock={setReportLockDate} onOpenReport={() => setTab("ledger")} onSignOut={onSignOut} />}


        {status === "below" && (
          <div role="alert" data-testid="below-target-alert" className="alert-flash rounded-xl border-2 border-expense bg-expense px-3 py-3 text-expense-foreground">
            <p className="text-base font-extrabold">🚨 DIGNIIN: Xisaabtaadu way ka yaraatay xadkii laga rabay!</p>
            <p className="mt-1 text-sm font-semibold tabular-nums">
              Xadka: {formatMoney(branch.target_amount, ctx.currencyCode)} • Waxaa dhiman{" "}
              {formatMoney(branch.target_amount - currentBalance, ctx.currencyCode)}
            </p>
          </div>
        )}
        {status === "above" && (
          <p role="status" data-testid="above-target-banner" className="rounded-xl border-2 border-income bg-income-soft px-3 py-3 text-base font-bold text-income">
            Hambalyo! Xisaabtaadu way ka badatay xadkii laga rabay 🎉
          </p>
        )}


        {show.ledger && lv("ledger") === "view" && <p className="rounded-xl border border-border bg-muted px-3 py-2 text-sm font-semibold text-muted-foreground">Aragti Keliya — xisaabta waad arki kartaa, waxna ma diri kartid.</p>}
        {show.ledger && <div className={lv("ledger") === "view" ? "view-only" : ""}><ReconciliationSheet ctx={ctx} focusDate={reportLocked ? reportLockDate : null} readOnly={lv("ledger") !== "full"} /></div>}
        {!reportLocked && lv("cash") !== "off" && <CashierCard ctx={ctx} readOnly={lv("cash") !== "full"} />}

        <div ref={tabsRef} className="scroll-mt-28">
        <Tabs value={activeTab} onValueChange={(next) => { if (!reportLocked || next === "ledger") setTab(next); }} className="space-y-5">
          <TabsList aria-label="Qaybaha meheradda" className={`employee-tabs grid h-auto w-full gap-1.5 bg-transparent p-0 ${TAB_COLUMNS[openTabs.length] ?? "grid-cols-3"}`}>
            {show.ledger && <TabsTrigger value="ledger" data-theme="accounting" className="dashboard-tab"><Calculator aria-hidden="true" />Xisaabta</TabsTrigger>}
            {show.attendance && <TabsTrigger value="attendance" disabled={reportLocked} data-theme="attendance" className="dashboard-tab"><Clock aria-hidden="true" />Xaadiriska</TabsTrigger>}
            {show.messages && <TabsTrigger value="messages" disabled={reportLocked} data-theme="messages" className="dashboard-tab">
              <MessageSquare aria-hidden="true" />
              Fariimaha
              <UnreadBadge count={messaging.unreadTotal} />
            </TabsTrigger>}
          </TabsList>

          <TabsContent value="attendance" className={lv("attendance") === "view" ? "view-only" : ""}>
            <AttendanceCard branchId={branch.id} userId={ctx.userId} currencyCode={ctx.currencyCode} readOnly={lv("attendance") !== "full"} />
          </TabsContent>

          <TabsContent value="messages" className="space-y-4">
            {lv("messages") === "view" && <p className="rounded-xl border border-border bg-muted px-3 py-2 text-sm font-semibold text-muted-foreground">Aragti Keliya — fariimaha waad akhrin kartaa, waxna ma diri kartid.</p>}
            <MessagesPanel messaging={messaging} openThread={openThread} readOnly={lv("messages") !== "full"} />
          </TabsContent>

          <TabsContent value="ledger" className="space-y-6">
            {!reportLocked && (
              <section className="space-y-3">
                <h2 className="text-base font-semibold text-foreground">Diiwaanka Xisaabaadka • {branch.name}</h2>
                <DailyLedger ctx={ctx} branchId={branch.id} entries={entries} isLoading={isLoading} readOnly={lv("ledger") !== "full"} />
              </section>
            )}
          </TabsContent>
        </Tabs>
        </div>
        {!reportLocked && lv("slsh") !== "off" && <div className={lv("slsh") === "view" ? "view-only" : ""}><SlshWithdrawalTab ctx={ctx} readOnly={lv("slsh") !== "full"} /></div>}
      </main>
    </div>
  );
}
