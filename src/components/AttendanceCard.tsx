import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Clock, LogOut, Play, Timer, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAttendanceSettings, useBranchAttendance, useMyAttendance, useShiftStaff } from "@/hooks/useBranchAttendance";
import { useNow } from "@/hooks/useNow";
import {
  DEFAULT_ATTENDANCE_SETTINGS,
  SHIFT_KEY_LABEL,
  activeShiftKey,
  formatClock,
  formatElapsed,
  pickClockInStaff,
  recordPenalty,
  shiftKeyLabel,
  shiftWindow,
  smartShift,
  type AttendanceRow,
} from "@/lib/attendance";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";

interface AttendanceCardProps {
  branchId: string;
  userId: string;
  currencyCode: string;
  /** "Aragti Keliya": the card shows the shift but cannot clock anyone in or out. */
  readOnly: boolean;
}

/** "27/12" for a YYYY-MM-DD work date. */
function shortDate(date: string): string {
  const [, month, day] = date.split("-");
  return `${day ?? ""}/${month ?? ""}`;
}

/**
 * One-tap clock-in on the shop phone: the name, the shift and the assigned accounts are filled in, the server sets the time
 * and closes any shift left open. Only the chosen person's own shifts are shown.
 */
export function AttendanceCard({ branchId, userId, currencyCode, readOnly }: AttendanceCardProps) {
  const queryClient = useQueryClient();
  const now = useNow();
  const { data: staff = [], isLoading: staffLoading } = useShiftStaff(userId);
  const { data: branchRecords = [] } = useBranchAttendance(branchId);
  const settings = useAttendanceSettings().data ?? DEFAULT_ATTENDANCE_SETTINGS;
  const [picked, setPicked] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // The name is recomputed once a minute, not every second, so the screen does not flicker between people.
  const minute = Math.floor(now / 60_000);
  const guessed = useMemo(
    () => pickClockInStaff(staff, branchRecords, settings, new Date(minute * 60_000)),
    [staff, branchRecords, settings, minute],
  );
  const me = choosing ? undefined : staff.find((s) => s.id === (picked ?? guessed));
  const { data: mine = [] } = useMyAttendance(me?.id ?? null);
  const active = mine.find((r) => r.clock_out_at === null);
  const history = mine.filter((r) => r.id !== active?.id);
  const detected = me ? smartShift(settings, me.shift, new Date(now)) : null;
  const accounts = me ? me.accounts.filter((a) => !skipped.includes(a.id)) : [];
  const accountNames = useMemo(() => new Map(staff.flatMap((s) => s.accounts.map((a) => [a.id, a.name] as const))), [staff]);

  // A name picked by hand lasts for the shift it was picked in, so the next shift's employee is never clocked in under it.
  const runningShift = activeShiftKey(settings, new Date(minute * 60_000));
  useEffect(() => { setPicked(null); setChoosing(false); }, [runningShift]);

  // Every account the Admin assigned is ticked again whenever the name changes.
  useEffect(() => { setSkipped([]); }, [me?.id]);

  const choose = (id: string) => { setPicked(id); setChoosing(false); };

  const clockIn = async () => {
    if (!me || !detected) return;
    if (accounts.length === 0) { toast.error("Calaamadee ugu yaraan hal akoon."); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("clock_in_accounts", { _staff_id: me.id, _shift: detected.key, _accounts: accounts.map((a) => a.id) });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    setPicked(me.id);
    await queryClient.invalidateQueries({ queryKey: ["attendance"] });
    if (data?.is_late) {
      toast.error(`Daahay ⏰ — ${me.full_name} wuxuu daahay ${data.late_minutes} daqiiqo. Ganaax: ${formatMoney(Number(data.penalty_amount), currencyCode)}. Admin-ka waa la ogeysiiyay.`, { duration: 9000 });
    } else {
      toast.success(`${me.full_name} wuxuu bilaabay shaqada ${formatClock(data?.clock_in_at)}. Shaqo wacan!`);
    }
  };

  const clockOut = async (record: AttendanceRow) => {
    setBusy(true);
    const { error } = await supabase.rpc("staff_check_out", { _record_id: record.id });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await queryClient.invalidateQueries({ queryKey: ["attendance"] });
    toast.success(`${me?.full_name ?? "Shaqaale"} wuu dhameeyay shaqada.`);
  };

  const covered = (r: AttendanceRow) => r.covered_account_ids.map((id) => accountNames.get(id) ?? "Akoon").join(", ");
  const lateBadge = (r: AttendanceRow) => r.is_late ? (
    <span className="rounded-md bg-expense px-1.5 py-0.5 font-bold text-expense-foreground">Daahay ⏰{r.excused ? " • La cafiyay" : ` -${formatMoney(recordPenalty(r), currencyCode)}`}</span>
  ) : (
    <span className="rounded-md bg-income-soft px-1.5 py-0.5 font-bold text-income">Waqtigii ✓</span>
  );

  return (
    <section data-testid="attendance-card" className="space-y-4 rounded-xl border-2 border-section-attendance/30 bg-section-attendance/5 p-4">
      <h2 className="flex items-center gap-2 text-base font-bold text-section-attendance"><Clock className="h-5 w-5 shrink-0" aria-hidden="true" />Xaadiriska</h2>

      {readOnly && <p className="rounded-md bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">Aragti Keliya — akoonkan xaadiris ma qori karo.</p>}

      {staffLoading ? null : staff.length === 0 ? (
        <p className="rounded-lg bg-muted px-3 py-3 text-sm text-muted-foreground">Weli shaqaale laguma xilsaarin akoonkan. Admin-ka ha ku daro magacyada shaqaalaha.</p>
      ) : !me ? (
        <div className="space-y-2 rounded-lg border border-border bg-background p-3" role="group" aria-label="Dooro magacaaga">
          <p className="text-sm font-bold text-foreground">Dooro magacaaga</p>
          <div className="grid gap-2">
            {staff.map((s) => (
              <Button key={s.id} type="button" variant="outline" className="h-12 justify-start gap-2 text-left text-sm font-bold" onClick={() => choose(s.id)}>
                <UserRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 truncate">{s.full_name}</span>
                <span className="ml-auto shrink-0 text-[11px] font-medium text-muted-foreground">{shiftKeyLabel(s.shift)}</span>
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
            <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-foreground" data-testid="attendance-name">
              <UserRound className="h-4 w-4 shrink-0 text-section-attendance" aria-hidden="true" />
              <span className="min-w-0 break-words">{me.full_name}</span>
            </p>
            {staff.length > 1 && <Button type="button" size="sm" variant="ghost" className="shrink-0 text-xs" disabled={busy} onClick={() => setChoosing(true)}>Beddel magaca</Button>}
          </div>

          {active ? (
            <div className="space-y-2 rounded-lg border border-income bg-background p-3" data-testid="attendance-active">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <div className="min-w-0 space-y-0.5">
                  <p className="break-words text-sm font-bold text-foreground">🟢 Shaqada waad ku jirtaa</p>
                  <p className="break-words text-xs text-muted-foreground">{shiftKeyLabel(active.shift_key ?? active.shift)} • Bilaabay {formatClock(active.clock_in_at)}</p>
                  <p className="break-words text-xs font-semibold text-foreground">Akoonnada: {covered(active) || "—"}</p>
                  <p className="text-xs">{lateBadge(active)}</p>
                </div>
                <div className="text-right">
                  <p className="flex items-center justify-end gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><Timer className="h-3.5 w-3.5" aria-hidden="true" />Saacadda Shaqada</p>
                  <p data-testid="shift-timer" className="text-xl font-extrabold tabular-nums text-income">{formatElapsed(now - new Date(active.clock_in_at).getTime())}</p>
                </div>
              </div>
              <Button type="button" variant="outline" className="h-11 w-full gap-2 border-expense font-bold text-expense" disabled={busy || readOnly} onClick={() => void clockOut(active)}>
                <LogOut className="h-4 w-4" aria-hidden="true" />Dhamee Shaqada (Clock-Out)
              </Button>
            </div>
          ) : detected && (
            <fieldset disabled={busy || readOnly} className="space-y-3 rounded-lg border border-border bg-background p-3">
              <p className="text-sm font-bold text-foreground" data-testid="attendance-shift">
                {SHIFT_KEY_LABEL[detected.key]} <span className="font-medium tabular-nums text-muted-foreground">• {shiftWindow(settings, detected.key).start}–{shiftWindow(settings, detected.key).end}</span>
              </p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Akoonnada aad qabanayso galinkan">
                {me.accounts.map((a) => {
                  const on = !skipped.includes(a.id);
                  return (
                    <label key={a.id} className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold ${on ? "border-section-attendance bg-section-attendance/10 text-foreground" : "border-border text-muted-foreground"}`}>
                      <input type="checkbox" className="h-4 w-4 accent-[var(--section-attendance)]" checked={on}
                        onChange={(e) => setSkipped((prev) => (e.target.checked ? prev.filter((id) => id !== a.id) : [...prev, a.id]))} />
                      <span className="min-w-0 break-words">{a.name}</span>
                    </label>
                  );
                })}
              </div>
              <Button type="button" size="lg" className="h-16 w-full gap-2 bg-income text-lg font-extrabold text-primary-foreground hover:bg-income/90" disabled={accounts.length === 0} onClick={() => void clockIn()}>
                <Play className="h-6 w-6" aria-hidden="true" />
                {busy ? "Waa la qorayaa..." : "Bilow Shaqada"}
              </Button>
            </fieldset>
          )}

          {history.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Taariikhdayda Xaadiriska</p>
              <ul className="space-y-1.5" data-testid="attendance-history">
                {history.map((r) => (
                  <li key={r.id} className="rounded-lg border border-border bg-background p-2.5 text-xs text-muted-foreground">
                    <span className="font-semibold tabular-nums text-foreground">{shortDate(r.work_date)}</span> • {shiftKeyLabel(r.shift_key ?? r.shift)} • {formatClock(r.clock_in_at)} → {r.clock_out_at ? formatClock(r.clock_out_at) : "lama xidhin"} • {covered(r) || "—"} {lateBadge(r)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
