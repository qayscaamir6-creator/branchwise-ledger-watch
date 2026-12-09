import { StopAlarmBar } from "@/components/AlarmControls";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import suldaanLogo from "@/assets/suldaan-smart-logo.jpg.asset.json";
import type { UserContextDto } from "@/lib/accounting.functions";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BranchEntryRow } from "./BranchEntryRow";
import { AdminAccountsTab } from "./AdminAccountsTab";
import { AdminAttendanceTab } from "./AdminAttendanceTab";
import { AdminAuditTab } from "./AdminAuditTab";
import { MessagesPanel, UnreadBadge } from "./MessagesPanel";
import { useMessaging } from "@/hooks/useMessaging";
import { useMessagesDeepLink } from "@/hooks/useMessagesDeepLink";
import { PushBanner } from "./PushBanner";
import { ReconciliationSheet } from "./ReconciliationSheet";

interface AdminViewProps {
  ctx: UserContextDto;
  onSignOut: () => void;
}

export function AdminView({ ctx, onSignOut }: AdminViewProps) {
  const queryClient = useQueryClient();
  const [selectedBranchId] = useState<string>("all");
  const messaging = useMessaging(ctx);
  const { tab, setTab, openThread, tabsRef } = useMessagesDeepLink("ledger");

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
          <Button variant="ghost" size="sm" onClick={onSignOut} className="gap-1.5 text-muted-foreground">
            <LogOut className="h-4 w-4" />
            Ka bax
          </Button>
        </div>
        <div className="mx-auto max-w-5xl">
          <StopAlarmBar />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-5">
        <PushBanner />


        <div ref={tabsRef} className="scroll-mt-28">
        <Tabs value={tab} onValueChange={setTab} className="space-y-5">
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-5">
            <TabsTrigger value="ledger">Xisaabaadka</TabsTrigger>
            <TabsTrigger value="attendance">Xaadiriska</TabsTrigger>
            <TabsTrigger value="accounts">Akoonnada</TabsTrigger>
            <TabsTrigger value="messages" className="gap-1.5">
              Fariimaha
              <UnreadBadge count={messaging.unreadTotal} />
            </TabsTrigger>
            <TabsTrigger value="audit" className="col-span-2 sm:col-span-1">Diiwaanka Falalka</TabsTrigger>
          </TabsList>

          <TabsContent value="ledger" className="space-y-5">
            <ReconciliationSheet ctx={ctx} />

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
            <MessagesPanel messaging={messaging} openThread={openThread} />
          </TabsContent>
        </Tabs>
        </div>
      </main>
    </div>
  );
}