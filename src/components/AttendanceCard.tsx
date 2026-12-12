import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  ATTENDANCE_COLUMNS,
  SHIFTS,
  SHIFT_LABEL,
  formatClock,
  previousDay,
  shiftLabel,
  shortTime,
  todayInZone,
  type AttendanceRow,
  type Shift,
  type StaffRow,
} from "@/lib/attendance";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

const selectClass =
  "h-12 w-full rounded-md border border-input bg-background px-3 text-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

interface AttendanceCardProps {
  branchId: string;
  dayDeadline: string | null;
  nightDeadline: string | null;
}

/** Check-in on the shared branch phone: staff pick their name and shift; the server sets the time. */
export function AttendanceCard({ branchId, dayDeadline, nightDeadline }: AttendanceCardProps) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [staffId, setStaffId] = useState("");
  const [shift, setShift] = useState<Shift>("day");
  const [busy, setBusy] = useState(false);

  const { data: staff = [] } = useQuery({
    queryKey: ["staff", branchId],
    queryFn: async (): Promise<StaffRow[]> => {
      const { data, error } = await supabase
        .from("staff_members")
        .select("id, branch_id, full_name, shift, active")
        .eq("branch_id", branchId)
        .eq("active", true)
        .order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: records = [] } = useQuery({
    queryKey: ["attendance", "today", branchId],
    queryFn: async (): Promise<AttendanceRow[]> => {
      // Yesterday is included so a night shift that is still open after midnight stays on screen.
      const { data, error } = await supabase
        .from("attendance_records")
        .select(ATTENDANCE_COLUMNS)
        .eq("branch_id", branchId)
        .gte("work_date", previousDay(todayInZone()))
        .order("clock_in_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const today = todayInZone();
  const visible = records.filter((r) => r.work_date === today || r.clock_out_at === null);
  const staffName = (id: string | null) => staff.find((s) => s.id === id)?.full_name ?? "Shaqaale";

  const pickStaff = (id: string) => {
    setStaffId(id);
    const member = staff.find((s) => s.id === id);
    if (member) setShift(member.shift === "night" ? "night" : "day");
  };

  const checkIn = async () => {
    if (!staffId) {
      toast.error("Dooro magacaaga.");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.rpc("staff_check_in", { _staff_id: staffId, _shift: shift });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["attendance"] });
    const name = staffName(staffId);
    if (data?.is_late) {
      toast.error(`Daahay ⏰ — ${name} wuxuu daahay ${data.late_minutes} daqiiqo. Ganaax: $3.00. Admin-ka waa la ogeysiiyay.`, { duration: 9000 });
    } else {
      toast.success(`${name} waa la xaadiriyay ${formatClock(data?.clock_in_at)}. Shaqo wacan!`);
    }
    setOpen(false);
    setStaffId("");
  };

  const checkOut = async (record: AttendanceRow) => {
    setBusy(true);
    const { error } = await supabase.rpc("staff_check_out", { _record_id: record.id });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["attendance"] });
    toast.success(`${staffName(record.staff_id)} wuu ka baxay shaqada.`);
  };

  return (
    <section data-testid="attendance-card" className="space-y-3 rounded-xl border-2 border-section-attendance/30 bg-section-attendance/5 p-4">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-base font-bold text-section-attendance">
          <Clock className="h-5 w-5 shrink-0 text-section-attendance" />
          Xaadiriska
        </h2>
        <p className="text-xs tabular-nums text-muted-foreground">
          {SHIFT_LABEL.day}: ka hor {shortTime(dayDeadline) || "11:00"} • {SHIFT_LABEL.night}: ka hor {shortTime(nightDeadline) || "23:00"}
        </p>
      </div>

      <Button type="button" size="lg" data-theme="attendance" className="dashboard-action h-14 w-full gap-2 text-base font-bold" onClick={() => setOpen(true)}>
        <UserCheck className="h-5 w-5" />
        Iska Xaadiiri
      </Button>

      {visible.length > 0 && (
        <ul className="space-y-2" data-testid="attendance-today">
          {visible.map((r) => (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-border bg-background p-2.5">
              <div className="min-w-0 space-y-0.5">
                <p className="truncate text-sm font-semibold text-foreground">{staffName(r.staff_id)}</p>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums text-muted-foreground">
                  <span>{shiftLabel(r.shift)} • {formatClock(r.clock_in_at)}{r.clock_out_at ? ` → ${formatClock(r.clock_out_at)}` : ""}</span>
                  {r.is_late ? (
                    <span className="rounded-md bg-expense px-1.5 py-0.5 font-bold text-expense-foreground">
                      Daahay ⏰{r.excused ? " • La cafiyay" : " -$3.00"}
                    </span>
                  ) : (
                    <span className="rounded-md bg-income-soft px-1.5 py-0.5 font-bold text-income">Waqtigii ✓</span>
                  )}
                </p>
              </div>
              {r.clock_out_at === null && (
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => checkOut(r)}>
                  Ka Bax
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
          <DialogHeader>
            <DialogTitle>Iska Xaadiiri</DialogTitle>
            <DialogDescription>Dooro magacaaga iyo galinkaaga, kadibna riix "Xaadiiri Hadda". Waqtiga nidaamka ayaa qoraya.</DialogDescription>
          </DialogHeader>
          {staff.length === 0 ? (
            <p className="rounded-lg bg-muted px-3 py-3 text-sm text-muted-foreground">
              Weli shaqaale laguma darin meheraddan. Admin-ka ha ku daro magacyada shaqaalaha.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="attendance-staff">Magacaaga</Label>
                <select id="attendance-staff" className={selectClass} value={staffId} disabled={busy} onChange={(e) => pickStaff(e.target.value)}>
                  <option value="">— Dooro magac —</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="attendance-shift">Galinka</Label>
                <select id="attendance-shift" className={selectClass} value={shift} disabled={busy} onChange={(e) => setShift(e.target.value === "night" ? "night" : "day")}>
                  {SHIFTS.map((s) => (
                    <option key={s} value={s}>{SHIFT_LABEL[s]}</option>
                  ))}
                </select>
              </div>
              <Button type="button" size="lg" data-theme="attendance" className="dashboard-action h-14 w-full gap-2 text-base font-bold" disabled={busy || !staffId} onClick={checkIn}>
                <UserCheck aria-hidden="true" className="h-5 w-5 shrink-0" />
                {busy ? "Waa la qorayaa..." : "Xaadiiri Hadda"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
