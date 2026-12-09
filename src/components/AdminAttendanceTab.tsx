import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import {
  ATTENDANCE_COLUMNS,
  LATE_PENALTY_USD,
  SHIFTS,
  SHIFT_LABEL,
  currentMonth,
  formatClock,
  monthRange,
  shiftLabel,
  shortTime,
  summarizeAttendance,
  todayInZone,
  type AttendanceRow,
  type StaffRow,
} from "@/lib/attendance";
import { formatEntryDate, formatMoney } from "@/lib/format";
import { branchColor } from "@/lib/branch-colors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BranchBadge } from "./BranchBadge";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

export function AdminAttendanceTab({ ctx }: { ctx: UserContextDto }) {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => currentMonth());
  const [day, setDay] = useState(() => todayInZone());
  const [editingShift, setEditingShift] = useState<Record<string, { day?: string; night?: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newBranch, setNewBranch] = useState("");
  const [newShift, setNewShift] = useState("day");

  const { data: staff = [] } = useQuery({
    queryKey: ["staff", "all"],
    queryFn: async (): Promise<StaffRow[]> => {
      const { data, error } = await supabase
        .from("staff_members")
        .select("id, branch_id, full_name, shift, active")
        .order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: monthRows = [], isLoading } = useQuery({
    queryKey: ["attendance", "month", month],
    queryFn: async (): Promise<AttendanceRow[]> => {
      const { from, toExclusive } = monthRange(month);
      const { data, error } = await supabase
        .from("attendance_records")
        .select(ATTENDANCE_COLUMNS)
        .gte("work_date", from)
        .lt("work_date", toExclusive)
        .order("clock_in_at", { ascending: false })
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: dayRows = [] } = useQuery({
    queryKey: ["attendance", "day", day],
    queryFn: async (): Promise<AttendanceRow[]> => {
      const { data, error } = await supabase
        .from("attendance_records")
        .select(ATTENDANCE_COLUMNS)
        .eq("work_date", day)
        .order("clock_in_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  const branchMap = useMemo(() => new Map(ctx.branches.map((b) => [b.id, b])), [ctx.branches]);
  const staffMap = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const branchOrder = (id: string) => branchMap.get(id)?.branch_number ?? 99;
  const sortedStaff = useMemo(
    () => staff.slice().sort((a, b) => branchOrder(a.branch_id) - branchOrder(b.branch_id) || a.full_name.localeCompare(b.full_name)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [staff, branchMap],
  );
  const summary = useMemo(() => summarizeAttendance(monthRows, staff.map((s) => s.id)), [monthRows, staff]);
  // The monthly table lists active staff plus anyone who has records in the selected month.
  const summaryStaff = sortedStaff.filter((s) => s.active || (summary[s.id]?.daysWorked ?? 0) > 0);
  const totalDeduction = summaryStaff.reduce((sum, s) => sum + (summary[s.id]?.deduction ?? 0), 0);
  const lateRows = monthRows.filter((r) => r.is_late);

  const refreshStaff = () => queryClient.invalidateQueries({ queryKey: ["staff"] });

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
    if (error) {
      toast.error(error.message);
      return;
    }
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
    if (name.length < 2 || name.length > 80) {
      toast.error("Magacu waa inuu ahaadaa 2 ilaa 80 xaraf.");
      return;
    }
    if (!newBranch) {
      toast.error("Dooro meheradda.");
      return;
    }
    setBusy("add-staff");
    const { error } = await supabase.from("staff_members").insert({ full_name: name, branch_id: newBranch, shift: newShift });
    setBusy(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${name} waa lagu daray shaqaalaha.`);
    setNewName("");
    await refreshStaff();
  };

  const updateStaff = async (id: string, patch: { branch_id?: string; shift?: string; active?: boolean }) => {
    setBusy(`staff-${id}`);
    const { error } = await supabase.from("staff_members").update(patch).eq("id", id);
    setBusy(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Shaqaalaha waa la cusboonaysiiyay.");
    await refreshStaff();
  };

  const setExcused = async (row: AttendanceRow, excused: boolean) => {
    setBusy(`excuse-${row.id}`);
    const { error } = await supabase.rpc("set_attendance_excused", { _record_id: row.id, _excused: excused });
    setBusy(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(excused ? "Ganaaxa waa la cafiyay — lacag kama go'ayso." : "Cafiskii waa laga noqday.");
    await queryClient.invalidateQueries({ queryKey: ["attendance"] });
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
                {row.excused ? "Daahay • La cafiyay" : `Daahay ⏰ ${row.late_minutes} daq. • -${formatMoney(LATE_PENALTY_USD, ctx.currencyCode)}`}
              </span>
            ) : (
              <span className="rounded-md bg-income-soft px-1.5 py-0.5 text-[11px] font-bold text-income">Waqtigii ✓</span>
            )}
          </div>
          <p className="text-xs tabular-nums text-muted-foreground">
            {withDate ? `${formatEntryDate(row.work_date)} • ` : ""}
            {shiftLabel(row.shift)} • Xaadiray {formatClock(row.clock_in_at)}
            {row.clock_out_at ? ` • Baxay ${formatClock(row.clock_out_at)}` : ""}
            {row.shift_start_time ? ` • Xadka ${shortTime(row.shift_start_time)}` : ""}
          </p>
        </div>
        {row.is_late && (
          <Button type="button" size="sm" variant={row.excused ? "ghost" : "outline"} disabled={busy === `excuse-${row.id}`} onClick={() => setExcused(row, !row.excused)}>
            {row.excused ? "Ka noqo" : "Cafi"}
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-7">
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
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Maalintan weli cidna ma xaadirin.
          </div>
        ) : (
          <div className="space-y-2" data-testid="attendance-daily">{dayRows.map((r) => renderRecord(r, false))}</div>
        )}
      </section>

      <section className="space-y-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">Soo Koobidda Bisha</h2>
            <p className="text-xs text-muted-foreground">Daahitaan kasta: -{formatMoney(LATE_PENALTY_USD, ctx.currencyCode)} mushaharka</p>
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
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-sm text-muted-foreground">
                    {isLoading ? "Waa la soo dejinayaa..." : "Marka hore ku dar shaqaalaha hoos."}
                  </td>
                </tr>
              ) : (
                summaryStaff.map((s) => {
                  const b = branchMap.get(s.branch_id);
                  const sum = summary[s.id] ?? { daysWorked: 0, lateCount: 0, excusedCount: 0, deduction: 0 };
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
                      <td className={`px-3 py-2.5 text-right font-bold tabular-nums ${sum.deduction > 0 ? "text-expense" : "text-muted-foreground"}`}>
                        {money(sum.deduction)}
                      </td>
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
        <h2 className="text-base font-semibold text-foreground">Shaqaalaha</h2>
        <form onSubmit={addStaff} className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-end">
          <div className="space-y-1">
            <Label htmlFor="staff-name" className="text-[11px] text-muted-foreground">Magaca shaqaalaha</Label>
            <Input id="staff-name" value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} placeholder="Tusaale: Axmed Cali" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="staff-branch" className="text-[11px] text-muted-foreground">Meheradda</Label>
            <select id="staff-branch" className={selectClass} value={newBranch} onChange={(e) => setNewBranch(e.target.value)}>
              <option value="">— Dooro —</option>
              {ctx.branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="staff-shift" className="text-[11px] text-muted-foreground">Galinka</Label>
            <select id="staff-shift" className={selectClass} value={newShift} onChange={(e) => setNewShift(e.target.value)}>
              {SHIFTS.map((s) => (
                <option key={s} value={s}>{SHIFT_LABEL[s]}</option>
              ))}
            </select>
          </div>
          <Button type="submit" disabled={busy === "add-staff"}>Ku dar Shaqaale</Button>
        </form>

        {sortedStaff.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Weli shaqaale laguma darin. Ku dar magacyada si ay isu xaadiriyaan.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="staff-list">
            {sortedStaff.map((s) => (
              <div key={s.id} className={`space-y-2 rounded-lg border border-border bg-card p-3 ${s.active ? "" : "opacity-60"}`}>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {s.full_name}
                    {!s.active && <span className="ml-1.5 text-[11px] font-medium text-muted-foreground">(La joojiyay)</span>}
                  </p>
                  <Button type="button" size="sm" variant="ghost" disabled={busy === `staff-${s.id}`} onClick={() => updateStaff(s.id, { active: !s.active })}>
                    {s.active ? "Jooji" : "Soo celi"}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select className={selectClass} aria-label={`Meheradda ${s.full_name}`} value={s.branch_id} disabled={busy === `staff-${s.id}`} onChange={(e) => updateStaff(s.id, { branch_id: e.target.value })}>
                    {ctx.branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                  <select className={selectClass} aria-label={`Galinka ${s.full_name}`} value={s.shift} disabled={busy === `staff-${s.id}`} onChange={(e) => updateStaff(s.id, { shift: e.target.value })}>
                    {SHIFTS.map((sh) => (
                      <option key={sh} value={sh}>{SHIFT_LABEL[sh]}</option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Saacadaha Xadka Xaadiriska</h2>
          <p className="text-xs text-muted-foreground">Qofkii ka dambeeya saacaddan waxaa loo qorayaa "Daahay ⏰".</p>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                  <Button type="button" size="sm" variant="outline" disabled={!changed || busy === `shift-${b.id}`} onClick={() => saveShift(b.id)}>
                    Kaydi
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
