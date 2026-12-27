import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlarmClock, Lock, LogOut, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { BranchDto } from "@/lib/accounting.functions";
import { DEFAULT_ATTENDANCE_SETTINGS, activeShiftKey, activeShiftWorkDate, formatClock, shiftKeyLabel, shiftTeamLock, shiftWindow } from "@/lib/attendance";
import { formatEntryDate, formatMoney } from "@/lib/format";
import {
  currentShiftWindow,
  formatCountdown,
  formatDeadlineClock,
  formatShiftTime,
  reportDeadline,
  teamLabel,
} from "@/lib/shift-enforcement";
import { useAttendanceSettings, useBranchAttendance, useBranchStaff } from "@/hooks/useBranchAttendance";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";

const selectClass =
  "h-12 w-full rounded-md border border-input bg-background px-3 text-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

interface ShiftEnforcementProps {
  branch: BranchDto;
  currencyCode: string;
  /** False for a view-only account: it cannot clock anyone in, so the check-in lock must not shut it out. */
  lockEnabled: boolean;
  /** The date whose report must be sent before anything else, or null when nothing is locked. */
  onReportLock: (reportDate: string | null) => void;
  onOpenReport: () => void;
  onSignOut: () => void;
}

/** Shift-start check-in lock, the last-hour report countdown and the missed-deadline notice for a branch phone. */
export function ShiftEnforcement({ branch, currencyCode, lockEnabled, onReportLock, onOpenReport, onSignOut }: ShiftEnforcementProps) {
  const queryClient = useQueryClient();
  const [now, setNow] = useState<number | null>(null);
  const [staffId, setStaffId] = useState("");
  const [busy, setBusy] = useState(false);

  // The clock starts after mount so the server-rendered page and the browser agree.
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const staff = useBranchStaff(branch.id);
  const attendance = useBranchAttendance(branch.id);
  const window_ = now === null ? null : currentShiftWindow(now, branch.shift_start_time, branch.night_shift_start_time);
  const previousDate = window_ ? currentShiftWindow(window_.startsAt - 1, branch.shift_start_time, branch.night_shift_start_time).workDate : null;
  const dates = window_ && previousDate ? Array.from(new Set([previousDate, window_.workDate])) : [];

  const reports = useQuery({
    queryKey: ["daily-closings", "deadline", branch.id, dates.join(",")],
    enabled: dates.length > 0,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from("daily_closings")
        .select("closing_date")
        .eq("branch_id", branch.id)
        .in("closing_date", dates);
      if (error) throw error;
      return (data ?? []).map((row) => row.closing_date);
    },
  });

  // Nothing locks while data is loading or unreadable: a network fault must not shut staff out.
  // The lock follows Dejinta Xaadiriska, the same shift times the clock-in accepts; the report deadline keeps the branch times.
  const settings = useAttendanceSettings().data ?? DEFAULT_ATTENDANCE_SETTINGS;
  const activeKey = now === null ? null : activeShiftKey(settings, new Date(now));
  const lock = lockEnabled && now !== null && activeKey && staff.data && attendance.data ? shiftTeamLock(activeKey, activeShiftWorkDate(settings, new Date(now)), staff.data, attendance.data) : null;
  const deadline = now !== null && reports.data ? reportDeadline(now, branch.shift_start_time, branch.night_shift_start_time, new Set(reports.data)) : null;
  const lockedReportDate = deadline?.state === "locked" ? deadline.reportDate : null;

  useEffect(() => {
    onReportLock(lockedReportDate);
  }, [lockedReportDate, onReportLock]);

  const waiting = lock && staff.data ? staff.data.filter((member) => lock.waitingIds.includes(member.id)) : [];
  const chosen = waiting.some((member) => member.id === staffId) ? staffId : waiting.length === 1 ? (waiting[0]?.id ?? "") : "";
  const penalty = formatMoney(settings.late_penalty, currencyCode);

  const checkIn = async () => {
    if (!activeKey || !chosen) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("clock_in_accounts", { _staff_id: chosen, _shift: activeKey, _accounts: [branch.id] });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    const name = waiting.find((member) => member.id === chosen)?.full_name ?? "Shaqaale";
    await queryClient.invalidateQueries({ queryKey: ["attendance"] });
    if (data?.is_late) {
      toast.error(`Daahay ⏰ — ${name} wuxuu daahay ${data.late_minutes} daqiiqo. Ganaax: ${penalty}. Admin-ka waa la ogeysiiyay.`, { duration: 9000 });
    } else {
      toast.success(`${name} waa la xaadiriyay ${formatClock(data?.clock_in_at)}. Shaqo wacan!`);
    }
    setStaffId("");
  };

  const startTime = activeKey ? shiftWindow(settings, activeKey).start : "";

  return (
    <>
      {deadline?.state === "countdown" && (
        <div role="alert" data-testid="report-countdown" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-2 border-gold bg-gold-soft px-3 py-3 text-gold-foreground">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-base font-extrabold">
              <AlarmClock className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="min-w-0">Dir oo xidh xisaabta galinka!</span>
            </p>
            <p className="mt-1 text-sm font-semibold">
              Waqtigu wuxuu ku eg yahay {formatDeadlineClock(deadline.deadlineAt)}. Haddii aan la dirin, shaashaddu way xidhmaysaa.
            </p>
            <Button type="button" size="sm" className="mt-2 bg-navy text-navy-foreground hover:bg-navy/90" onClick={onOpenReport}>Tag Xisaabta</Button>
          </div>
          <p aria-label="Waqtiga hadhay" className="shrink-0 rounded-lg bg-navy px-3 py-2 text-2xl font-extrabold tabular-nums text-navy-foreground">
            {formatCountdown(deadline.msLeft)}
          </p>
        </div>
      )}
      {deadline?.state === "locked" && (
        <div role="alert" data-testid="report-lock" className="rounded-xl border-2 border-expense bg-expense px-3 py-3 text-expense-foreground">
          <p className="flex items-center gap-2 text-base font-extrabold">
            <Lock className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0">Waqtigii xisaabta wuu dhaafay ({formatDeadlineClock(deadline.deadlineAt)})</span>
          </p>
          <p className="mt-1 text-sm font-semibold">
            Dir xisaabta {formatEntryDate(deadline.reportDate)} si aad shaqada u sii wadato. Wax kale lama samayn karo ilaa la diro.
          </p>
        </div>
      )}

      <AlertDialog open={Boolean(lock?.locked)}>
        <AlertDialogContent
          data-testid="attendance-lock"
          onEscapeKeyDown={(event) => event.preventDefault()}
          className="left-0 top-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col items-center justify-center gap-4 overflow-y-auto rounded-none border-0 bg-background px-5 text-center sm:rounded-none"
        >
          <div className="rounded-3xl bg-section-attendance/15 p-5 text-section-attendance"><AlarmClock className="h-12 w-12" aria-hidden="true" /></div>
          <AlertDialogTitle className="max-w-md text-2xl font-extrabold text-foreground">Waqtigii shaqadu wuu bilaabmay!</AlertDialogTitle>
          <AlertDialogDescription className="max-w-md text-base leading-relaxed">
            {activeKey ? `${shiftKeyLabel(activeKey)} (${startTime})` : ""} • {branch.name}. Shaashaddu way xidhan tahay ilaa kooxda oo dhami iska xaadiriso. Xaadiris kasta oo ka dambeeya {startTime} waa Daahay ⏰, waxaana si toos ah looga jarayaa {penalty}.
          </AlertDialogDescription>
          <div className="w-full max-w-sm space-y-3 text-left">
            <label className="block space-y-1.5 text-sm font-semibold text-foreground">
              <span>Magacaaga</span>
              <select className={selectClass} value={chosen} disabled={busy} onChange={(event) => setStaffId(event.target.value)}>
                <option value="">— Dooro magac —</option>
                {waiting.map((member) => (
                  <option key={member.id} value={member.id}>{member.full_name}</option>
                ))}
              </select>
            </label>
            <Button type="button" size="lg" data-theme="attendance" className="dashboard-action h-auto min-h-14 w-full gap-2 whitespace-normal text-base font-bold" disabled={busy || !chosen} onClick={() => void checkIn()}>
              <UserCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
              {busy ? "Waa la qorayaa..." : "Iska Xaadi Hadda"}
            </Button>
          </div>
          <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={onSignOut}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Ka bax akoonka
          </Button>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
