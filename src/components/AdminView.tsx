import { StopAlarmBar } from "@/components/AlarmControls";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Banknote, ClipboardList, IdCard, LogOut, NotebookPen, MessageSquare, ScrollText, Settings, UserCheck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import suldaanLogo from "@/assets/suldaan-smart-logo.jpg.asset.json";
import type { UserContextDto } from "@/lib/accounting.functions";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DailyLedger } from "./DailyLedger";
import { AdminAccountsTab } from "./AdminAccountsTab";
import { AdminAttendanceTab } from "./AdminAttendanceTab";
import { AdminAuditTab } from "./AdminAuditTab";
import { MessagesPanel, UnreadBadge } from "./MessagesPanel";
import { useMessaging } from "@/hooks/useMessaging";
import { useMessagesDeepLink } from "@/hooks/useMessagesDeepLink";
import { PushBanner } from "./PushBanner";
import { ReconciliationSheet } from "./ReconciliationSheet";
import { AppUpdateButton } from "./AppUpdateButton";
import { SlshWithdrawalTab } from "./SlshWithdrawalTab";
import { AdminSettingsTab } from "./AdminSettingsTab";
import { CompanyRecordsGate } from "./CompanyRecordsGate";
import { canAccessCompanyRecords } from "@/lib/company-records";
import { ThemeToggle } from "./ThemeToggle";
import { StaffFilesGate } from "./StaffFilesGate";
import { canAccessStaffFiles } from "@/lib/staff-files";
import { CompanyRulesTab } from "./CompanyRulesTab";
import { useFeatures } from "@/hooks/useFeatures";
import { BusinessModules } from "./BusinessModules";
import { CashMonitor } from "./CashMonitor";

const BOTTOM_COLUMNS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" };

function ViewOnlyNote({ show }: { show: boolean }) {
  return show ? <p className="rounded-xl border border-border bg-muted px-3 py-2 text-sm font-semibold text-muted-foreground">Aragti Keliya — qaybtan waad arki kartaa, waxna kama beddeli kartid.</p> : null;
}

interface AdminViewProps {
  ctx: UserContextDto;
  onSignOut: () => void;
}

export function AdminView({ ctx, onSignOut }: AdminViewProps) {
  const queryClient = useQueryClient();
  const [selectedBranchId] = useState<string>("all");
  const messaging = useMessaging(ctx);
  const showStaffFiles = canAccessStaffFiles(ctx.role, ctx.isMainAdmin);
  const { tab: wantedTab, setTab, openThread, tabsRef } = useMessagesDeepLink("messages");
  const features = useFeatures(ctx);
  const lv = features.level;
  /** Sections the permission switches closed disappear from the navigation; Dejinta always stays. */
  const closed = (["ledger", "attendance", "accounts", "slsh", "audit", "rules", "messages"] as const).filter((key) => lv(key) === "off");
  const isClosed = (key: string) => (closed as ReadonlyArray<string>).includes(key);
  const tab = isClosed(wantedTab) ? (["messages", "ledger"].find((key) => !isClosed(key)) ?? "settings") : wantedTab;

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["admin-all-entries"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accounting_entries")
        .select("id, branch_id, entry_date, income, expense, notes, voice_note_path, voice_note_duration_sec, created_at, shift")
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  const showCompanyRecords = canAccessCompanyRecords(ctx.role === "admin", ctx.isMainAdmin);

  const branchMap = useMemo(() => new Map(ctx.branches.map((b) => [b.id, b])), [ctx.branches]);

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
    <Tabs value={tab} onValueChange={setTab} className="admin-dashboard min-h-screen bg-background">
      <header className="admin-header sticky top-0 z-10 border-b border-border">
        <div className="admin-header-banner">
        <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 sm:px-4 sm:py-4">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <img
              src={suldaanLogo.url}
              alt=""
              className="admin-header-logo h-9 w-9 shrink-0 rounded-lg border object-cover sm:h-14 sm:w-14 sm:rounded-xl"
            />
            <div className="min-w-0">
              <h1 className={`font-extrabold uppercase leading-tight tracking-tight sm:text-2xl ${ctx.isMainAdmin ? "text-sm" : "text-xs"}`}>
                {ctx.isMainAdmin ? "SULDAAN SMART • ADMIN" : "SULDAAN SMART • MAAMULAHA SHAQADA & SHAQAALAHA"}
              </h1>
              <p className="admin-header-secondary hidden text-xs font-semibold uppercase leading-tight tracking-wide sm:block">XISAABAADKA SHIRKADDA SULDAAN ONLINE BUSINESS</p>
              {ctx.adminLabel && (
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold text-foreground sm:mt-1" data-testid="admin-label">
                  <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 sm:px-2 ${ctx.isMainAdmin ? "bg-navy text-navy-foreground" : "border border-gold bg-gold-soft font-bold text-gold-foreground shadow-xs"}`}>{ctx.isMainAdmin ? ctx.adminLabel : `⭐ ${ctx.adminLabel}`}</span>
                  {ctx.fullName ? <span className="admin-header-secondary min-w-0 truncate">{ctx.fullName}</span> : null}
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle onBanner />
          <Button variant="ghost" size="sm" onClick={onSignOut} aria-label="Ka bax" className="admin-sign-out h-10 gap-1.5 px-2.5">
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Ka bax</span>
          </Button>
          </div>
        </div>
        </div>
        <div className="mx-auto max-w-5xl">
          <StopAlarmBar />
        </div>
      </header>

      {/* Only the slim banner stays pinned; the shortcuts scroll away so the section itself is on screen straight away. */}
      <div className="admin-shortcuts mx-auto max-w-5xl px-3 pt-2 sm:px-4">
        <div className="flex justify-end pb-2">
          <AppUpdateButton />
        </div>
          <TabsList aria-label="Qaybaha degdegga ah" className="admin-quick-access">
            {!isClosed("attendance") && <TabsTrigger value="attendance" data-theme="attendance" className="admin-quick-card"><UserCheck aria-hidden="true" /><span>Xaadiriska</span></TabsTrigger>}
            {!isClosed("accounts") && <TabsTrigger value="accounts" data-theme="accounts" className="admin-quick-card"><Wallet aria-hidden="true" /><span>Akoonnada</span></TabsTrigger>}
            {!isClosed("slsh") && <TabsTrigger value="slsh" data-theme="cash" className="admin-quick-card"><Banknote aria-hidden="true" /><span>Lacagta SLSH</span></TabsTrigger>}
            {!isClosed("audit") && <TabsTrigger value="audit" data-theme="audit" className="admin-quick-card"><ClipboardList aria-hidden="true" /><span>Diiwaanka Falalka</span></TabsTrigger>}
          </TabsList>
          {(showStaffFiles || !isClosed("rules")) && <TabsList aria-label="Shaqaalaha iyo xeerarka" className={`admin-slim-row mt-2 grid h-auto w-full gap-2 bg-transparent p-0 ${showStaffFiles && !isClosed("rules") ? "grid-cols-2" : "grid-cols-1"}`}>
            {showStaffFiles && <TabsTrigger value="staff-files" data-theme="staff" className="dashboard-tab min-w-0 whitespace-normal text-center"><IdCard aria-hidden="true" /><span>Faylasha Shaqaalaha</span></TabsTrigger>}
            {!isClosed("rules") && <TabsTrigger value="rules" data-theme="rules" className="dashboard-tab min-w-0 whitespace-normal text-center"><ScrollText aria-hidden="true" /><span>Xeerarka Shirkadda</span></TabsTrigger>}
          </TabsList>}
      </div>

      <main className="mx-auto max-w-5xl space-y-4 px-3 pt-3 sm:space-y-6 sm:px-4 sm:pt-5">
        <PushBanner />
        <BusinessModules features={features} />
        {features.failed && <p role="alert" className="rounded-xl border border-destructive px-3 py-3 text-sm font-semibold text-destructive">Awoodahaaga lama soo dejin karin. Fadlan dib u fur app-ka.</p>}

        <div ref={tabsRef} className="scroll-mt-20 space-y-5">
          <TabsContent value="ledger" className={`space-y-5 ${lv("ledger") === "view" ? "view-only" : ""}`}>
            {lv("cash") !== "off" && <CashMonitor ctx={ctx} />}
            <ViewOnlyNote show={lv("ledger") === "view"} />
            <ReconciliationSheet ctx={ctx} readOnly={lv("ledger") !== "full"} />

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-foreground">
                {selectedBranchId === "all"
                  ? "Dhammaan Diiwaanka Xisaabaadka"
                  : `Diiwaanka ${branchMap.get(selectedBranchId)?.name ?? ""}`}
              </h2>
              <DailyLedger ctx={ctx} entries={visibleEntries} isLoading={isLoading} readOnly={lv("ledger") !== "full"} onDeleteEntry={(id) => void handleDeleteEntry(id)} />
            </section>
          </TabsContent>

          <TabsContent value="attendance">
            <div className={lv("attendance") === "view" ? "view-only" : ""}><AdminAttendanceTab ctx={ctx} readOnly={lv("attendance") !== "full"} /></div>
          </TabsContent>

          <TabsContent value="accounts" className={`space-y-4 ${lv("accounts") === "view" ? "view-only" : ""}`}>
            <ViewOnlyNote show={lv("accounts") === "view"} />
            <fieldset disabled={lv("accounts") !== "full"} className="min-w-0"><AdminAccountsTab ctx={ctx} presence={messaging.presence} /></fieldset>
          </TabsContent>

          {showStaffFiles && (
            <TabsContent value="staff-files">
              <StaffFilesGate ctx={ctx} />
            </TabsContent>
          )}

          <TabsContent value="rules" className={`space-y-4 ${lv("rules") === "view" ? "view-only" : ""}`}>
            <ViewOnlyNote show={lv("rules") === "view"} />
            <CompanyRulesTab ctx={ctx} readOnly={lv("rules") !== "full"} />
          </TabsContent>

          {showCompanyRecords && (
            <TabsContent value="records">
              <CompanyRecordsGate ctx={ctx} />
            </TabsContent>
          )}

          <TabsContent value="slsh" className={`space-y-4 ${lv("slsh") === "view" ? "view-only" : ""}`}>
            <ViewOnlyNote show={lv("slsh") === "view"} />
            <SlshWithdrawalTab ctx={ctx} readOnly={lv("slsh") !== "full"} />
          </TabsContent>

          <TabsContent value="settings">
            <AdminSettingsTab ctx={ctx} />
          </TabsContent>

          <TabsContent value="audit">
            <AdminAuditTab />
          </TabsContent>

          <TabsContent value="messages" className="space-y-4">
            <ViewOnlyNote show={lv("messages") === "view"} />
            <MessagesPanel messaging={messaging} openThread={openThread} readOnly={lv("messages") !== "full"} />
          </TabsContent>
        </div>
      </main>
      <div className="admin-bottom-bar">
        <TabsList aria-label="Qaybaha ugu muhiimsan" className={`admin-bottom-tabs ${BOTTOM_COLUMNS[1 + (showCompanyRecords ? 1 : 0) + (isClosed("ledger") ? 0 : 1) + (isClosed("messages") ? 0 : 1)] ?? "grid-cols-4"}`}>
          {!isClosed("ledger") && <TabsTrigger value="ledger" className="admin-bottom-tab"><BarChart3 aria-hidden="true" /><span>Xisaabaadka</span></TabsTrigger>}
          {!isClosed("messages") && <TabsTrigger value="messages" className="admin-bottom-tab">
            <span className="relative inline-flex"><MessageSquare aria-hidden="true" /><span className="absolute -right-4 -top-2"><UnreadBadge count={messaging.unreadTotal} /></span></span>
            <span>Fariimaha</span>
          </TabsTrigger>}
          {showCompanyRecords && <TabsTrigger value="records" className="admin-bottom-tab"><NotebookPen aria-hidden="true" /><span>Xisaabta Shirkada</span></TabsTrigger>}
          <TabsTrigger value="settings" className="admin-bottom-tab"><Settings aria-hidden="true" /><span>Dejinta</span></TabsTrigger>
        </TabsList>
      </div>
    </Tabs>
  );
}