import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Clock, LogOut, Play, Timer } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAttendanceSettings, useBranchAttendance, useShiftStaff } from "@/hooks/useBranchAttendance";
import { useNow } from "@/hooks/useNow";
import {
  DEFAULT_ATTENDANCE_SETTINGS,
  SHIFT_KEYS,
  SHIFT_KEY_LABEL,
  activeShiftKey,
  formatClock,
  formatElapsed,
  recordPenalty,
  shiftKeyLabel,
  shiftWindow,
  todayInZone,
  type AttendanceRow,
  type ShiftKey,
} from "@/lib/attendance";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

const selectClass =
  "h-12 w-full rounded-md border border-input bg-background px-3 text-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

interface AttendanceCardProps {
  branchId: string;
  userId: string;
  currencyCode: string;
  /** "Aragti Keliya": the card shows who is working but cannot clock anyone in or out. */
  readOnly: boolean;
}

/** One-step clock-in on the shared shop phone: name, shift and every account covered; the server sets the time. */
export function AttendanceCard({ branchId, userId, currencyCode, readOnly }: AttendanceCardProps) {
  const queryClient = useQueryClient();
  const now = useNow();
  const { data: staff = [] } = useShiftStaff(userId);
  const { data: records = [] } = useBranchAttendance(branchId);
  const settings = useAttendanceSettings().data ?? DEFAULT_ATTENDANCE_SETTINGS;
  const [staffId, setStaffId] = useState("");
  const [shift, setShift] = useState<ShiftKey | null>(null);
  const [accounts, setAccounts] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const member = staff.find((s) => s.id === staffId);
  const chosenShift = shift ?? activeShiftKey(settings, new Date(now));
  const accountNames = useMemo(() => new Map(staff.flatMap((s) => s.accounts.map((a) => [a.id, a.name] as const))), [staff]);
  const staffName = (id: string | null) => staff.find((s) => s.id === id)?.full_name ?? "Shaqaale";
  const today = todayInZone(new Date(now));
  const open = records.filter((r) => r.clock_out_at === null);
  const finished = records.filter((r) => r.clock_out_at !== null && r.work_date === today);

  // Choosing a name ticks every account the Admin assigned to that person.
  useEffect(() => {
    setAccounts(member ? member.accounts.map((a) => a.id) : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staffId]);

  const clockIn = async () => {
    if (!member) { toast.error("Dooro magacaaga."); return; }
    if (accounts.length === 0) { toast.error("Calaamadee ugu yaraan hal akoon."); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("clock_in_accounts", { _staff_id: member.id, _shift: chosenShift, _accounts: accounts });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await queryClient.invalidateQueries({ queryKey: ["attendance"] });
    if (data?.is_late) {
      toast.error(`Daahay ⏰ — ${member.full_name} wuxuu daahay ${data.late_minutes} daqiiqo. Ganaax: ${formatMoney(Number(data.penalty_amount), currencyCode)}. Admin-ka waa la ogeysiiyay.`, { duration: 9000 });
    } else {
      toast.success(`${member.full_name} wuxuu bilaabay shaqada ${formatClock(data?.clock_in_at)}. Shaqo wacan!`);
    }
    setStaffId("");
    setShift(null);
  };

  const clockOut = async (record: AttendanceRow) => {
    setBusy(true);
    const { error } = await supabase.rpc("staff_check_out", { _record_id: record.id });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await queryClient.invalidateQueries({ queryKey: ["attendance"] });
    toast.success(`${staffName(record.staff_id)} wuu dhameeyay shaqada.`);
  };

  const covered = (r: AttendanceRow) => r.covered_account_ids.map((id) => accountNames.get(id) ?? "Akoon").join(", ");
  const lateBadge = (r: AttendanceRow) => r.is_late ? (
    <span className="rounded-md bg-expense px-1.5 py-0.5 font-bold text-expense-foreground">Daahay ⏰{r.excused ? " • La cafiyay" : ` -${formatMoney(recordPenalty(r), currencyCode)}`}</span>
  ) : (
    <span className="rounded-md bg-income-soft px-1.5 py-0.5 font-bold text-income">Waqtigii ✓</span>
  );

  return (
    <section data-testid="attendance-card" className="space-y-4 rounded-xl border-2 border-section-attendance/30 bg-section-attendance/5 p-4">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-base font-bold text-section-attendance"><Clock className="h-5 w-5 shrink-0" aria-hidden="true" />Xaadiriska</h2>
        <p className="text-xs tabular-nums text-muted-foreground">
          {SHIFT_KEYS.map((key) => `${SHIFT_KEY_LABEL[key]} ${shiftWindow(settings, key).start}–${shiftWindow(settings, key).end}`).join(" • ")} • Fursad: {settings.grace_minutes} daqiiqo
        </p>
      </div>

      {open.length > 0 && (
        <ul className="space-y-2" data-testid="attendance-active">
          {open.map((r) => (
            <li key={r.id} className="space-y-2 rounded-lg border border-income bg-background p-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <div className="min-w-0 space-y-0.5">
                  <p className="break-words text-sm font-bold text-foreground">🟢 {staffName(r.staff_id)}</p>
                  <p className="break-words text-xs text-muted-foreground">{shiftKeyLabel(r.shift_key ?? r.shift)} • Bilaabay {formatClock(r.clock_in_at)}</p>
                  <p className="break-words text-xs font-semibold text-foreground">Akoonnada: {covered(r) || "—"}</p>
                  <p className="text-xs">{lateBadge(r)}</p>
                </div>
                <div className="text-right">
                  <p className="flex items-center justify-end gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><Timer className="h-3.5 w-3.5" aria-hidden="true" />Saacadda Shaqada</p>
                  <p data-testid="shift-timer" className="text-xl font-extrabold tabular-nums text-income">{formatElapsed(now - new Date(r.clock_in_at).getTime())}</p>
                </div>
              </div>
              <Button type="button" variant="outline" className="h-11 w-full gap-2 border-expense font-bold text-expense" disabled={busy || readOnly} onClick={() => void clockOut(r)}>
                <LogOut className="h-4 w-4" aria-hidden="true" />Dhamee Shaqada (Clock-Out)
              </Button>
            </li>
          ))}
        </ul>
      )}

      <fieldset disabled={busy || readOnly} className="space-y-4 rounded-lg border border-border bg-background p-3">
        <legend className="px-1 text-sm font-bold text-foreground">Bilow Shaqada (Clock-In)</legend>
        {readOnly && <p className="rounded-md bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">Aragti Keliya — akoonkan xaadiris ma qori karo.</p>}
        {staff.length === 0 ? (
          <p className="rounded-lg bg-muted px-3 py-3 text-sm text-muted-foreground">Weli shaqaale laguma xilsaarin akoonkan. Admin-ka ha ku daro magacyada shaqaalaha.</p>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="attendance-staff">Magacaaga</Label>
              <select id="attendance-staff" className={selectClass} value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                <option value="">— Dooro magac —</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5" role="radiogroup" aria-label="Galinka">
              <p className="text-sm font-medium text-foreground">Galinka</p>
              <div className="grid grid-cols-3 gap-1.5">
                {SHIFT_KEYS.map((key) => (
                  <button key={key} type="button" role="radio" aria-checked={chosenShift === key} onClick={() => setShift(key)}
                    className={`min-h-12 rounded-md border px-1 py-1.5 text-xs font-bold leading-tight ${chosenShift === key ? "border-section-attendance bg-section-attendance text-section-on-color" : "border-input bg-background text-foreground"}`}>
                    {SHIFT_KEY_LABEL[key]}
                    <span className="block text-[10px] font-medium tabular-nums opacity-80">{shiftWindow(settings, key).start}</span>
                  </button>
                ))}
              </div>
            </div>
            {member && (
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-foreground">Akoonnada aad qabanayso galinkan</p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {member.accounts.map((a) => (
                    <label key={a.id} className="flex min-h-11 items-center gap-2.5 rounded-md border border-input bg-background px-3 text-sm font-semibold text-foreground">
                      <input type="checkbox" className="h-5 w-5 accent-[var(--section-attendance)]" checked={accounts.includes(a.id)}
                        onChange={(e) => setAccounts((prev) => (e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id)))} />
                      <span className="min-w-0 break-words">{a.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <Button type="button" size="lg" data-theme="attendance" className="dashboard-action h-14 w-full gap-2 text-base font-bold" disabled={!member || accounts.length === 0} onClick={() => void clockIn()}>
              <Play className="h-5 w-5" aria-hidden="true" />
              {busy ? "Waa la qorayaa..." : "Bilow Shaqada (Clock-In)"}
            </Button>
          </>
        )}
      </fieldset>

      {finished.length > 0 && (
        <ul className="space-y-1.5" data-testid="attendance-today">
          {finished.map((r) => (
            <li key={r.id} className="rounded-lg border border-border bg-background p-2.5 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{staffName(r.staff_id)}</span> • {shiftKeyLabel(r.shift_key ?? r.shift)} • {formatClock(r.clock_in_at)} → {formatClock(r.clock_out_at)} • {covered(r) || "—"} {lateBadge(r)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
