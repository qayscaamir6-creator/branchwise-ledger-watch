import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import {
  ATTENDANCE_COLUMNS,
  DEFAULT_ATTENDANCE_SETTINGS,
  SHIFT_KEYS,
  SHIFT_KEY_LABEL,
  SHIFT_LABEL,
  currentMonth,
  formatClock,
  formatElapsed,
  fromZoneInput,
  monthRange,
  recordPenalty,
  shiftKeyLabel,
  shortTime,
  todayInZone,
  toShiftKey,
  toZoneInput,
  type AttendanceRow,
  type AttendanceSummary,
  type StaffRow,
} from "@/lib/attendance";
import { formatEntryDate, formatMoney } from "@/lib/format";
import { branchColor } from "@/lib/branch-colors";
import { useAttendanceSettings } from "@/hooks/useBranchAttendance";
import { useNow } from "@/hooks/useNow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BranchBadge } from "./BranchBadge";
import { AttendanceSettingsCard } from "./AttendanceSettingsCard";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
const emptySummary: AttendanceSummary = { daysWorked: 0, lateCount: 0, excusedCount: 0, deduction: 0 };
type Correction = { row: AttendanceRow; clockIn: string; clockOut: string; accounts: string[] };

export function AdminAttendanceTab({ ctx, readOnly = false }: { ctx: UserContextDto; readOnly?: boolean }) {
  const queryClient = useQueryClient();
  const now = useNow();
  const settings = useAttendanceSettings().data ?? DEFAULT_ATTENDANCE_SETTINGS;
  const [month, setMonth] = useState(() => currentMonth());
  const [day, setDay] = useState(() => todayInZone());
  const [editingShift, setEditingShift] = useState<Record<string, { day?: string; night?: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newBranch, setNewBranch] = useState("");
  const [newShift, setNewShift] = useState("afternoon");
  const [correction, setCorrection] = useState<Correction | null>(null);

  const { data: staff = [] } = useQuery({
    queryKey: ["staff", "all"],
    queryFn: async (): Promise<StaffRow[]> => {
      const { data, error } = await supabase.from("staff_members").select("id, branch_id, full_name, shift, active, preferred_shift").order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: assignments = [] } = useQuery({
    queryKey: ["staff", "assignments"],
    queryFn: async () => {
      const { data, error } = await supabase.from("staff_account_assignments").select("staff_id, branch_id").limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: lateRows = [] } = useQuery({
    queryKey: ["attendance", "lates", month],
    queryFn: async (): Promise<AttendanceRow[]> => {
      const { from, toExclusive } = monthRange(month);
      const { data, error } = await supabase.from("attendance_records").select(ATTENDANCE_COLUMNS).gte("work_date", from).lt("work_date", toExclusive).eq("is_late", true).order("clock_in_at", { ascending: false }).limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  // Totals are summed in the database over every record of the month, so they stay right however many rows there are.
  const { data: payroll = [], isLoading } = useQuery({
    queryKey: ["attendance", "payroll", month],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("attendance_payroll", { _month: `${month}-01` });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: dayRows = [] } = useQuery({
    queryKey: ["attendance", "day", day],
    queryFn: async (): Promise<AttendanceRow[]> => {
      const { data, error } = await supabase.from("attendance_records").select(ATTENDANCE_COLUMNS).eq("work_date", day).order("clock_in_at", { ascending: false }).limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: openRows = [] } = useQuery({
    queryKey: ["attendance", "open"],
    queryFn: async (): Promise<AttendanceRow[]> => {
      const { data, error } = await supabase.from("attendance_records").select(ATTENDANCE_COLUMNS).is("clock_out_at", null).order("clock_in_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const branchMap = useMemo(() => new Map(ctx.branches.map((b) => [b.id, b])), [ctx.branches]);
  const staffMap = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const assigned = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const a of assignments) map.set(a.staff_id, [...(map.get(a.staff_id) ?? []), a.branch_id]);
    return map;
  }, [assignments]);
  const branchOrder = (id: string) => branchMap.get(id)?.branch_number ?? 99;
  const sortedStaff = useMemo(
    () => staff.slice().sort((a, b) => branchOrder(a.branch_id) - branchOrder(b.branch_id) || a.full_name.localeCompare(b.full_name)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [staff, branchMap],
  );
  const summary = useMemo(() => {
    const out: Record<string, AttendanceSummary> = {};
    for (const row of payroll) {
      if (row.staff_id) out[row.staff_id] = { daysWorked: Number(row.days_worked), lateCount: Number(row.late_count), excusedCount: Number(row.excused_count), deduction: Number(row.deduction) };
    }
    return out;
  }, [payroll]);
  // The monthly table lists active staff plus anyone who has records in the selected month.
  const summaryStaff = sortedStaff.filter((s) => s.active || (summary[s.id]?.daysWorked ?? 0) > 0);
  const totalDeduction = summaryStaff.reduce((sum, s) => sum + (summary[s.id]?.deduction ?? 0), 0);
  const accountNames = (ids: ReadonlyArray<string>) => ids.map((id) => branchMap.get(id)?.name ?? "Akoon").join(", ");

  const refreshStaff = () => queryClient.invalidateQueries({ queryKey: ["staff"] });
  const refreshAttendance = () => queryClient.invalidateQueries({ queryKey: ["attendance"] });

  const saveShift = async (branchId: string) => {
    const b = branchMap.get(branchId);
    const edit = editingShift[branchId];
    if (!b || !edit) return;
    const dayTime = edit.day ?? shortTime(b.shift_start_time);
    const nightTime = edit.night ?? shortTime(b.night_shift_start_time);
    if (!/^\d{2}:\d{2}$/.test(dayTime) || !/^\d{2}:\d{2}$/.test(nightTime)) {
      toast.error("Geli labada saacadood, tusaale 11:00 iyo 23:00.");
      return;
    }
    setBusy(`shift-${branchId}`);
    const { error } = await supabase.rpc("set_branch_shift_times", { _branch_id: branchId, _day: dayTime, _night: nightTime });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(`Saacadaha ${b.name} waa la kaydiyay.`);
    setEditingShift((prev) => {
      const next = { ...prev };
      delete next[branchId];
      return next;
    });
    await queryClient.invalidateQueries({ queryKey: ["my-context"] });
  };

  const addStaff = async (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (name.length < 2 || name.length > 80) { toast.error("Magacu waa inuu ahaadaa 2 ilaa 80 xaraf."); return; }
    if (!newBranch) { toast.error("Dooro meheradda."); return; }
    const key = toShiftKey(newShift);
    setBusy("add-staff");
    const { error } = await supabase.from("staff_members").insert({ full_name: name, branch_id: newBranch, shift: key === "night" ? "night" : "day", preferred_shift: key });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(`${name} waa lagu daray shaqaalaha.`);
    setNewName("");
    await refreshStaff();
  };

  const updateStaff = async (id: string, patch: { branch_id?: string; active?: boolean }) => {
    setBusy(`staff-${id}`);
    const { error } = await supabase.from("staff_members").update(patch).eq("id", id);
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success("Shaqaalaha waa la cusboonaysiiyay.");
    await refreshStaff();
  };

  /** Shift and covered accounts are saved together, so a person is never left without an account. */
  const assign = async (member: StaffRow, accounts: string[], shift: string) => {
    if (accounts.length === 0) { toast.error("Shaqaale kastaa waa inuu yeeshaa ugu yaraan hal akoon."); return; }
    setBusy(`staff-${member.id}`);
    const { error } = await supabase.rpc("assign_staff_accounts", { _staff_id: member.id, _accounts: accounts, _shift: toShiftKey(shift) });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(`Xilsaarista ${member.full_name} waa la kaydiyay.`);
    await Promise.all([refreshStaff(), queryClient.invalidateQueries({ queryKey: ["audit-log"] })]);
  };

  const setExcused = async (row: AttendanceRow, excused: boolean) => {
    setBusy(`excuse-${row.id}`);
    const { error } = await supabase.rpc("set_attendance_excused", { _record_id: row.id, _excused: excused });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(excused ? "Ganaaxa waa la cafiyay — lacag kama go'ayso." : "Cafiskii waa laga noqday.");
    await refreshAttendance();
  };

  /** Force clock-out: closes every shift this person left open, at the current server time. */
  const closeShifts = async (member: { id: string; full_name: string }) => {
    setBusy(`close-${member.id}`);
    const { data, error } = await supabase.rpc("admin_close_staff_shifts", { _staff_id: member.id });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(data ? `Shaqada ${member.full_name} waa la xidhay ✅` : `${member.full_name} shaqo furan ma laha.`);
    await Promise.all([refreshAttendance(), queryClient.invalidateQueries({ queryKey: ["audit-log"] })]);
  };

  const saveCorrection = async () => {
    if (!correction) return;
    const clockIn = fromZoneInput(correction.clockIn);
    const clockOut = correction.clockOut ? fromZoneInput(correction.clockOut) : null;
    if (!clockIn || (correction.clockOut && !clockOut)) { toast.error("Geli waqti sax ah."); return; }
    if (correction.accounts.length === 0) { toast.error("Calaamadee ugu yaraan hal akoon."); return; }
    setBusy("correction");
    // The generated type marks the clock-out as required; the database accepts none for a shift still open.
    const { error } = await supabase.rpc("correct_attendance", { _record_id: correction.row.id, _clock_in: clockIn, _clock_out: clockOut as string, _accounts: correction.accounts });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success("Xaadiriska waa la saxay ✅");
    setCorrection(null);
    await Promise.all([refreshAttendance(), queryClient.invalidateQueries({ queryKey: ["audit-log"] })]);
  };

  const money = (n: number) => (n > 0 ? `-${formatMoney(n, ctx.currencyCode)}` : formatMoney(0, ctx.currencyCode));
  const staffName = (id: string | null) => (id ? staffMap.get(id)?.full_name : undefined) ?? "Shaqaale";

  const renderRecord = (row: AttendanceRow, withDate: boolean) => {
    const b = branchMap.get(row.branch_id);
    return (
      <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border bg-card p-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-semibold text-foreground">{staffName(row.staff_id)}</span>
            <span className="text-xs font-semibold" style={b ? { color: branchColor(b.branch_number) } : undefined}>{b?.name ?? "Meherad"}</span>
            {row.is_late ? (
              <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${row.excused ? "bg-muted text-muted-foreground" : "bg-expense text-expense-foreground"}`}>
                {row.excused ? "Daahay • La cafiyay" : `Daahay ⏰ ${row.late_minutes} daq. • -${formatMoney(recordPenalty(row), ctx.currencyCode)}`}
              </span>
            ) : (
              <span className="rounded-md bg-income-soft px-1.5 py-0.5 text-[11px] font-bold text-income">Waqtigii ✓</span>
            )}
          </div>
          <p className="text-xs tabular-nums text-muted-foreground">
            {withDate ? `${formatEntryDate(row.work_date)} • ` : ""}
            {shiftKeyLabel(row.shift_key ?? row.shift)} • Bilaabay {formatClock(row.clock_in_at)}
            {row.clock_out_at ? ` • Dhameeyay ${formatClock(row.clock_out_at)}` : ` • Saacadda Shaqada ${formatElapsed(now - new Date(row.clock_in_at).getTime())}`}
          </p>
          {row.covered_account_ids.length > 0 && <p className="break-words text-xs font-medium text-foreground">Akoonnada: {accountNames(row.covered_account_ids)}</p>}
        </div>
        {!readOnly && (
          <div className="flex flex-col gap-1.5">
            {row.is_late && (
              <Button type="button" size="sm" variant={row.excused ? "ghost" : "outline"} disabled={busy === `excuse-${row.id}`} onClick={() => setExcused(row, !row.excused)}>
                {row.excused ? "Ka noqo" : "Cafi"}
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" className="gap-1" aria-label={`Sax xaadiriska ${staffName(row.staff_id)}`}
              onClick={() => setCorrection({ row, clockIn: toZoneInput(row.clock_in_at), clockOut: toZoneInput(row.clock_out_at), accounts: row.covered_account_ids })}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />Sax
            </Button>
          </div>
        )}
      </div>
    );
  };

  const correctionAccounts = correction ? Array.from(new Set([...(correction.row.staff_id ? assigned.get(correction.row.staff_id) ?? [] : []), ...correction.row.covered_account_ids])) : [];

  return (
    <div className="space-y-7">
      {readOnly && <p className="rounded-xl border border-border bg-muted px-3 py-2 text-sm font-semibold text-muted-foreground">Aragti Keliya — xaadiriska waad arki kartaa, waxna kama beddeli kartid.</p>}

      <section className="space-y-3" data-testid="attendance-live">
        <div>
          <h2 className="text-base font-semibold text-foreground">Shaqada Ku Jira 🟢</h2>
          <p className="text-xs text-muted-foreground">{openRows.length} shaqaale ayaa hadda shaqada ku jira</p>
        </div>
        {openRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Hadda cidna shaqada kuma jirto.</div>
        ) : (
          <div className="space-y-2">{openRows.map((r) => renderRecord(r, r.work_date !== todayInZone(new Date(now))))}</div>
        )}
      </section>

      <AttendanceSettingsCard canEdit={ctx.isMainAdmin} />

      <section className="space-y-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">Xaadiriska Maalinta (Toos)</h2>
            <p className="text-xs text-muted-foreground">{dayRows.length} xaadiris • {dayRows.filter((r) => r.is_late).length} daahay</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="attendance-day" className="text-[11px] text-muted-foreground">Maalinta</Label>
            <Input id="attendance-day" type="date" className="w-40" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          </div>
        </div>
        {dayRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Maalintan weli cidna ma xaadirin.</div>
        ) : (
          <div className="space-y-2" data-testid="attendance-daily">{dayRows.map((r) => renderRecord(r, false))}</div>
        )}
      </section>

      <section className="space-y-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">Soo Koobidda Bisha — Ganaaxyada Mushaharka</h2>
            <p className="text-xs text-muted-foreground">Ganaaxa hadda: -{formatMoney(settings.late_penalty, ctx.currencyCode)} daahitaan kasta • Fursad {settings.grace_minutes} daqiiqo. Ganaaxa aan la cafin wuxuu ka go'aa mushaharka/commission-ka shaqaalaha.</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="attendance-month" className="text-[11px] text-muted-foreground">Bisha</Label>
            <Input id="attendance-month" type="month" className="w-40" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm" data-testid="attendance-summary">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2 font-semibold">Shaqaale</th>
                <th className="px-2 py-2 text-right font-semibold">Maalmo</th>
                <th className="px-2 py-2 text-right font-semibold">Daahay</th>
                <th className="px-3 py-2 text-right font-semibold">Ka go'aysa</th>
              </tr>
            </thead>
            <tbody>
              {summaryStaff.length === 0 ? (
                <tr><td colSpan={4} className="px-3 py-6 text-center text-sm text-muted-foreground">{isLoading ? "Waa la soo dejinayaa..." : "Marka hore ku dar shaqaalaha hoos."}</td></tr>
              ) : (
                summaryStaff.map((s) => {
                  const b = branchMap.get(s.branch_id);
                  const sum = summary[s.id] ?? emptySummary;
                  return (
                    <tr key={s.id} className="border-b border-border last:border-0">
                      <td className="px-3 py-2.5">
                        <span className="block font-semibold text-foreground">{s.full_name}</span>
                        <span className="block text-[11px] font-medium" style={b ? { color: branchColor(b.branch_number) } : undefined}>{b?.name ?? ""}</span>
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{sum.daysWorked}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        <span className={sum.lateCount > 0 ? "font-bold text-expense" : ""}>{sum.lateCount}</span>
                        {sum.excusedCount > 0 && <span className="block text-[11px] text-muted-foreground">+{sum.excusedCount} la cafiyay</span>}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-bold tabular-nums ${sum.deduction > 0 ? "text-expense" : "text-muted-foreground"}`}>{money(sum.deduction)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/50">
                <td className="px-3 py-2.5 font-bold" colSpan={3}>Wadarta ka go'aysa</td>
                <td className={`px-3 py-2.5 text-right font-bold tabular-nums ${totalDeduction > 0 ? "text-expense" : ""}`}>{money(totalDeduction)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {lateRows.length > 0 && (
          <div className="space-y-2" data-testid="attendance-lates">
            <h3 className="text-sm font-semibold text-foreground">Daahitaannada bishan — cafi haddii cudurdaar jiro</h3>
            {lateRows.map((r) => renderRecord(r, true))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Shaqaalaha &amp; Xilsaarista Akoonnada</h2>
          <p className="text-xs text-muted-foreground">Calaamadee akoonnada uu shaqaale kastaa qaban karo; wuxuu ka xaadiri karaa taleefanka mid kasta oo ka mid ah.</p>
        </div>
        <fieldset disabled={readOnly} className="space-y-3">
        <form onSubmit={addStaff} className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-end">
          <div className="space-y-1">
            <Label htmlFor="staff-name" className="text-[11px] text-muted-foreground">Magaca shaqaalaha</Label>
            <Input id="staff-name" value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} placeholder="Tusaale: Axmed Cali" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="staff-branch" className="text-[11px] text-muted-foreground">Meheradda</Label>
            <select id="staff-branch" className={selectClass} value={newBranch} onChange={(e) => setNewBranch(e.target.value)}>
              <option value="">— Dooro —</option>
              {ctx.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="staff-shift" className="text-[11px] text-muted-foreground">Galinka</Label>
            <select id="staff-shift" className={selectClass} value={newShift} onChange={(e) => setNewShift(e.target.value)}>
              {SHIFT_KEYS.map((s) => <option key={s} value={s}>{SHIFT_KEY_LABEL[s]}</option>)}
            </select>
          </div>
          <Button type="submit" disabled={busy === "add-staff"}>Ku dar Shaqaale</Button>
        </form>

        {sortedStaff.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Weli shaqaale laguma darin. Ku dar magacyada si ay isu xaadiriyaan.</div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="staff-list">
            {sortedStaff.map((s) => {
              const mine = assigned.get(s.id) ?? [];
              const shift = toShiftKey(s.preferred_shift ?? s.shift);
              const locked = busy === `staff-${s.id}`;
              return (
                <div key={s.id} className={`space-y-2 rounded-lg border border-border bg-card p-3 ${s.active ? "" : "opacity-60"}`}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <p className="break-words text-sm font-semibold text-foreground">
                      {s.full_name}
                      {!s.active && <span className="ml-1.5 text-[11px] font-medium text-muted-foreground">(La joojiyay)</span>}
                    </p>
                    <div className="flex shrink-0 items-center gap-1">
                      {openRows.some((r) => r.staff_id === s.id) && (
                        <Button type="button" size="sm" variant="outline" className="border-expense font-bold text-expense" disabled={locked || busy === `close-${s.id}`} onClick={() => void closeShifts(s)}>Xidh Shaqada</Button>
                      )}
                      <Button type="button" size="sm" variant="ghost" disabled={locked} onClick={() => updateStaff(s.id, { active: !s.active })}>{s.active ? "Jooji" : "Soo celi"}</Button>
                    </div>
                  </div>
                  {openRows.some((r) => r.staff_id === s.id) && <p className="text-xs font-semibold text-income">🟢 Shaqada ku jira — weli lama xidhin</p>}
                  <div className="grid grid-cols-2 gap-2">
                    <select className={selectClass} aria-label={`Meheradda ${s.full_name}`} value={s.branch_id} disabled={locked} onChange={(e) => updateStaff(s.id, { branch_id: e.target.value })}>
                      {ctx.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    <select className={selectClass} aria-label={`Galinka ${s.full_name}`} value={shift} disabled={locked || mine.length === 0} onChange={(e) => assign(s, mine, e.target.value)}>
                      {SHIFT_KEYS.map((sh) => <option key={sh} value={sh}>{SHIFT_KEY_LABEL[sh]}</option>)}
                    </select>
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Akoonnada ${s.full_name}`}>
                    {ctx.branches.map((b) => {
                      const on = mine.includes(b.id);
                      return (
                        <label key={b.id} className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-xs font-semibold ${on ? "border-section-attendance bg-section-attendance/10 text-foreground" : "border-border text-muted-foreground"}`}>
                          <input type="checkbox" className="h-4 w-4" checked={on} disabled={locked} onChange={() => assign(s, on ? mine.filter((id) => id !== b.id) : [...mine, b.id], shift)} />
                          {b.name}
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </fieldset>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Saacadaha Warbixinta Maalinlaha (meherad kasta)</h2>
          <p className="text-xs text-muted-foreground">Saacadahani waxay go'aamiyaan xilliga warbixinta maalinlaha ah la sugayo iyo galinka lagu calaamadeeyo xisaabta. Xaadiriska, qufulka shaashadda, daahitaanka iyo ganaaxa waxaa xukuma Dejinta Xaadiriska ee kore.</p>
        </div>
        <fieldset disabled={readOnly} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {ctx.branches.map((b) => {
            const savedDay = shortTime(b.shift_start_time);
            const savedNight = shortTime(b.night_shift_start_time);
            const dayValue = editingShift[b.id]?.day ?? savedDay;
            const nightValue = editingShift[b.id]?.night ?? savedNight;
            const changed = dayValue !== savedDay || nightValue !== savedNight;
            return (
              <div key={b.id} className="space-y-2 rounded-lg border border-border bg-card p-3">
                <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
                  <BranchBadge branchNumber={b.branch_number} name={b.name} size="sm" />
                  <span className="min-w-0 break-words" style={{ color: branchColor(b.branch_number) }}>{b.name}</span>
                </p>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                  <div className="space-y-1">
                    <Label htmlFor={`day-${b.id}`} className="text-[11px] text-muted-foreground">{SHIFT_LABEL.day}</Label>
                    <Input id={`day-${b.id}`} type="time" className="tabular-nums" value={dayValue} onChange={(e) => setEditingShift((prev) => ({ ...prev, [b.id]: { ...prev[b.id], day: e.target.value } }))} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`night-${b.id}`} className="text-[11px] text-muted-foreground">{SHIFT_LABEL.night}</Label>
                    <Input id={`night-${b.id}`} type="time" className="tabular-nums" value={nightValue} onChange={(e) => setEditingShift((prev) => ({ ...prev, [b.id]: { ...prev[b.id], night: e.target.value } }))} />
                  </div>
                  <Button type="button" size="sm" variant="outline" disabled={!changed || busy === `shift-${b.id}`} onClick={() => saveShift(b.id)}>Kaydi</Button>
                </div>
              </div>
            );
          })}
        </fieldset>
      </section>

      <Dialog open={correction !== null} onOpenChange={(next) => { if (!next && busy !== "correction") setCorrection(null); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
          <DialogHeader>
            <DialogTitle>Sax Xaadiriska • {correction ? staffName(correction.row.staff_id) : ""}</DialogTitle>
            <DialogDescription>Waqtiyadu waa waqtiga Hargeysa (UTC+3). Daahitaanka dib ayaa loo xisaabinayaa, saxitaankana waxaa lagu qorayaa Diiwaanka Falalka.</DialogDescription>
          </DialogHeader>
          {correction && (
            <fieldset disabled={busy === "correction"} className="space-y-4">
              <label className="block space-y-1.5 text-sm font-semibold"><span>Waqtiga Bilowga (Clock-In)</span><Input type="datetime-local" value={correction.clockIn} onChange={(e) => setCorrection({ ...correction, clockIn: e.target.value })} /></label>
              <label className="block space-y-1.5 text-sm font-semibold"><span>Waqtiga Dhammaadka (Clock-Out)</span><Input type="datetime-local" value={correction.clockOut} onChange={(e) => setCorrection({ ...correction, clockOut: e.target.value })} /><span className="block text-xs font-normal text-muted-foreground">Faaruq ka dhig haddii uu weli shaqada ku jiro.</span></label>
              <div className="space-y-1.5">
                <p className="text-sm font-semibold">Akoonnada uu qabtay</p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {correctionAccounts.map((id) => (
                    <label key={id} className="flex min-h-10 items-center gap-2 rounded-md border border-input px-3 text-sm font-medium">
                      <input type="checkbox" className="h-4 w-4" checked={correction.accounts.includes(id)} onChange={(e) => setCorrection({ ...correction, accounts: e.target.checked ? [...correction.accounts, id] : correction.accounts.filter((a) => a !== id) })} />
                      {branchMap.get(id)?.name ?? "Akoon"}
                    </label>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Si aad akoon kale ugu wareejiso, marka hore ku dar xilsaarista shaqaalaha.</p>
              </div>
            </fieldset>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={busy === "correction"} onClick={() => setCorrection(null)}>Jooji</Button>
            <Button disabled={busy === "correction"} onClick={() => void saveCorrection()}>Kaydi Saxitaanka</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
