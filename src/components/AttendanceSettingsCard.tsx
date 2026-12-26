import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAttendanceSettings } from "@/hooks/useBranchAttendance";
import { DEFAULT_ATTENDANCE_SETTINGS, SHIFT_KEYS, SHIFT_KEY_LABEL, shiftStartsError, shiftWindow, shortTime, type AttendanceSettings, type ShiftKey } from "@/lib/attendance";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

type Draft = { day: string; afternoon: string; night: string; grace: string; penalty: string };
const startOf: Record<ShiftKey, keyof Pick<Draft, "day" | "afternoon" | "night">> = { day: "day", afternoon: "afternoon", night: "night" };

/** Dejinta Xaadiriska: Admin Guud sets shift times, the grace period and the late penalty; everyone else reads them. */
export function AttendanceSettingsCard({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const saved = useAttendanceSettings();
  const current = saved.data ?? DEFAULT_ATTENDANCE_SETTINGS;
  const [edit, setEdit] = useState<Partial<Draft>>({});
  const draft: Draft = {
    day: edit.day ?? shortTime(current.day_start), afternoon: edit.afternoon ?? shortTime(current.afternoon_start), night: edit.night ?? shortTime(current.night_start),
    grace: edit.grace ?? String(current.grace_minutes), penalty: edit.penalty ?? String(current.late_penalty),
  };
  const preview: AttendanceSettings = { ...current, day_start: draft.day, afternoon_start: draft.afternoon, night_start: draft.night };
  const save = useMutation({
    mutationFn: async () => {
      const timeError = shiftStartsError(draft.day, draft.afternoon, draft.night);
      if (timeError) throw new Error(timeError);
      const grace = Number(draft.grace);
      const penalty = Number(draft.penalty);
      if (!Number.isInteger(grace) || grace < 0 || grace > 240) throw new Error("Fursaddu waa inay ahaataa 0 ilaa 240 daqiiqo.");
      if (draft.penalty.trim() === "" || !Number.isFinite(penalty) || penalty < 0 || penalty > 999_999_999) throw new Error("Lacagta ganaaxa sax ma aha.");
      const { error } = await supabase.from("attendance_settings").update({
        day_start: draft.day, day_end: draft.afternoon, afternoon_start: draft.afternoon, afternoon_end: draft.night, night_start: draft.night, night_end: draft.day,
        grace_minutes: grace, late_penalty: Math.round(penalty * 100) / 100,
      }).eq("id", true);
      if (error) throw error;
    },
    onSuccess: async () => {
      setEdit({});
      await queryClient.invalidateQueries({ queryKey: ["attendance-settings"] });
      toast.success("Dejinta Xaadiriska waa la kaydiyay ✅");
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="attendance-settings">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-foreground"><SlidersHorizontal className="h-5 w-5 text-section-attendance" aria-hidden="true" />Dejinta Xaadiriska - Admin</h2>
        <p className="mt-1 text-xs text-muted-foreground">Galin kastaa wuxuu dhammaadaa marka kan xiga bilaabmo (waqtiga Hargeysa, UTC+3). Isbeddelku wuxuu khuseeyaa xaadirisyada cusub; kuwii hore ganaaxoodii way haystaan.</p>
      </div>
      <fieldset disabled={!canEdit || save.isPending} className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-3">
          {SHIFT_KEYS.map((key) => (
            <label key={key} className="space-y-1 rounded-lg border border-border p-2.5 text-sm font-semibold text-foreground">
              <span>{SHIFT_KEY_LABEL[key]} — Bilowga</span>
              <Input type="time" className="tabular-nums" value={draft[startOf[key]]} onChange={(e) => setEdit((prev) => ({ ...prev, [startOf[key]]: e.target.value }))} />
              <span className="block text-xs font-medium tabular-nums text-muted-foreground">Dhammaadka: {shiftWindow(preview, key).end || "—"}</span>
            </label>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-sm font-semibold text-foreground"><span>Fursadda Daahitaanka (daqiiqo)</span><Input type="number" inputMode="numeric" min="0" max="240" step="1" value={draft.grace} onChange={(e) => setEdit((prev) => ({ ...prev, grace: e.target.value }))} /></label>
          <label className="space-y-1 text-sm font-semibold text-foreground"><span>Ganaaxa Daahitaanka ($)</span><Input type="number" inputMode="decimal" min="0" step="0.01" value={draft.penalty} onChange={(e) => setEdit((prev) => ({ ...prev, penalty: e.target.value }))} /></label>
        </div>
      </fieldset>
      {canEdit ? (
        <Button className="gap-2 bg-income text-income-foreground hover:bg-income/90" disabled={save.isPending || Object.keys(edit).length === 0} onClick={() => save.mutate()}>
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}Kaydi Dejinta Xaadiriska
        </Button>
      ) : <p className="text-xs text-muted-foreground">Admin Guud oo keliya ayaa beddeli kara dejintan.</p>}
    </section>
  );
}
